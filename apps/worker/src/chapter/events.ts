import { can, type Events, type EventDetail, type Role } from '@nucleate/shared';
import { and, count, eq, isNotNull, gt, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { events, members, signups } from './schema';
import { settingsForTasks } from './settings';

interface Actor {
  id: string;
  role: Role;
}

/** An event stays in Upcoming while it is under way. Past events are newest first. */
export function eventsFor(tx: Transaction, viewerId: string, now: Date): Events {
  const { id, title, startsAt, endsAt } = events;
  const rows = tx
    .select({ id, title, startsAt, endsAt, signup: signups.memberId, zone: signups.deviceZone })
    .from(events)
    .leftJoin(signups, and(eq(signups.eventId, id), eq(signups.memberId, viewerId)))
    .where(isNotNull(events.publishedAt))
    .orderBy(startsAt, id)
    .all();
  const result: Events = { upcoming: [], past: [] };
  const chapterZone = settingsForTasks(tx).timeZone;
  for (const row of rows) {
    const group = row.endsAt > now ? result.upcoming : result.past;
    group.push({
      id: row.id,
      title: row.title,
      startsAt: row.startsAt.toISOString(),
      ...(row.signup && { signupZone: row.zone ?? chapterZone }),
    });
  }
  result.past.reverse();
  return result;
}

export function eventFor(
  tx: Transaction,
  id: string,
  actor: Actor,
  now: Date,
): EventDetail | undefined {
  const row = tx
    .select()
    .from(events)
    .where(and(eq(events.id, id), isNotNull(events.publishedAt)))
    .get();
  if (!row?.publishedAt) return undefined;
  const confirmed =
    tx
      .select({ n: count() })
      .from(signups)
      .where(and(eq(signups.eventId, id), eq(signups.status, 'confirmed')))
      .get()?.n ?? 0;
  const signup = tx
    .select({ status: signups.status, zone: signups.deviceZone })
    .from(signups)
    .where(and(eq(signups.eventId, id), eq(signups.memberId, actor.id)))
    .get();
  return {
    id,
    viewerId: actor.id,
    signupOpen: row.startsAt > now,
    signup: signup?.status ?? null,
    ...(signup && { signupZone: signup.zone ?? settingsForTasks(tx).timeZone }),
    ...(can(actor, 'see-event-attendees', { owner: row.ownerId }) && {
      attendees: tx
        .select({ id: members.id, name: members.name })
        .from(signups)
        .innerJoin(members, eq(signups.memberId, members.id))
        .where(and(eq(signups.eventId, id), eq(signups.status, 'confirmed')))
        .orderBy(members.name, members.id)
        .all(),
    }),
    title: row.title,
    description: row.description,
    location: row.location,
    audience: row.audience,
    publishedAt: row.publishedAt.toISOString(),
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    placesLeft: Math.max(0, row.capacity - confirmed),
  };
}

/** Release the place and promote the longest-waiting eligible member in this transaction.
 * SQLite rowid records insertion order when the clock gives two signups the same millisecond. */
function leave(tx: Transaction, id: string, member: string) {
  const removed = tx
    .delete(signups)
    .where(and(eq(signups.eventId, id), eq(signups.memberId, member)))
    .returning({ status: signups.status })
    .get();
  if (removed?.status !== 'confirmed') return;
  // An owner may have reduced capacity since people registered.
  const room = tx.get<{ available: number }>(
    sql`SELECT capacity - (SELECT count(*) FROM signups WHERE event_id=${id} AND status='confirmed') AS available FROM events WHERE id=${id}`,
  );
  if (room.available <= 0) return;
  const next = tx
    .select({ member: signups.memberId })
    .from(signups)
    .innerJoin(members, eq(members.id, signups.memberId))
    .where(
      and(eq(signups.eventId, id), eq(signups.status, 'waiting'), eq(members.status, 'active')),
    )
    .orderBy(signups.createdAt, sql`${signups}.rowid`)
    .limit(1)
    .get();
  if (next)
    tx.update(signups)
      .set({ status: 'confirmed' })
      .where(and(eq(signups.eventId, id), eq(signups.memberId, next.member)))
      .run();
}

/** An inactive member releases future places, while past attendance stays on record. */
export function leaveFutureEvents(tx: Transaction, member: string, now: Date) {
  const rows = tx
    .select({ id: events.id })
    .from(signups)
    .innerJoin(events, eq(events.id, signups.eventId))
    .where(and(eq(signups.memberId, member), gt(events.startsAt, now)))
    .all();
  for (const { id } of rows) leave(tx, id, member);
  return rows.length > 0;
}

export function setSignup(
  tx: Transaction,
  id: string,
  actor: Actor,
  joined: boolean,
  now: Date,
  deviceZone?: string,
) {
  const event = eventFor(tx, id, actor, now);
  if (!event) return undefined;
  if (!event.signupOpen) return 'closed' as const;
  if (joined === Boolean(event.signup)) return event;
  if (joined)
    tx.insert(signups)
      .values({
        eventId: id,
        memberId: actor.id,
        deviceZone: deviceZone ?? null,
        status: event.placesLeft ? 'confirmed' : 'waiting',
        createdAt: now,
      })
      .run();
  else leave(tx, id, actor.id);
  return eventFor(tx, id, actor, now);
}
