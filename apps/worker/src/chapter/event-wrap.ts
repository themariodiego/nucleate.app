import { can, dateIn, eventCrewXp, firstInstantOfDate } from '@nucleate/shared';
import type { CrewChange } from '@nucleate/shared/crew';
import { and, count, eq, isNotNull } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { eventAttendance, eventRoles, events, eventWraps, members, signups } from './schema';
import { settingsForTasks } from './settings';
import { credit } from './xp';

type Event = typeof events.$inferSelect;
type Member = typeof members.$inferSelect;
type Attendance = Extract<CrewChange, { kind: 'attendance' }>;
type Wrap = Extract<CrewChange, { kind: 'wrap' }>;

function windowFor(tx: Transaction, event: Event, now: Date) {
  const zone = settingsForTasks(tx).timeZone;
  const day = dateIn(event.startsAt, zone);
  const begun = dateIn(now, zone) >= day;
  const ended = now >= event.endsAt;
  return {
    open: begun && !ended,
    ended,
    nextBoundaryInMs: ended ? null : +(begun ? event.endsAt : firstInstantOfDate(day, zone)) - +now,
  };
}

function canTick(tx: Transaction, event: Event, actor: Member) {
  const held = tx
    .select({ id: eventRoles.id })
    .from(eventRoles)
    .where(and(eq(eventRoles.eventId, event.id), eq(eventRoles.holderId, actor.id)))
    .limit(1)
    .get();
  return can(actor, 'check-in', { owner: event.ownerId, holdsRole: Boolean(held) });
}

function confirmed(id: string) {
  return and(eq(signups.eventId, id), eq(signups.status, 'confirmed'));
}

export function progressFor(tx: Transaction, event: Event, actor: Member, now: Date) {
  const { open, ended, nextBoundaryInMs } = windowFor(tx, event, now);
  const wrapUp =
    tx
      .select({
        attended: eventWraps.attended,
        worked: eventWraps.worked,
        change: eventWraps.change,
      })
      .from(eventWraps)
      .where(eq(eventWraps.eventId, event.id))
      .get() ?? null;
  const checkIn =
    open && canTick(tx, event, actor)
      ? tx
          .select({ id: members.id, name: members.name, recorded: eventAttendance.memberId })
          .from(signups)
          .innerJoin(members, eq(members.id, signups.memberId))
          .leftJoin(
            eventAttendance,
            and(
              eq(eventAttendance.eventId, signups.eventId),
              eq(eventAttendance.memberId, signups.memberId),
            ),
          )
          .where(confirmed(event.id))
          .orderBy(members.name, members.id)
          .all()
          .map(({ id, name, recorded }) => ({ id, name, present: recorded !== null }))
      : null;
  const writing =
    ended &&
    !wrapUp &&
    event.importedAttendance === null &&
    can(actor, 'manage-event-crew', { owner: event.ownerId });
  const countAtDoor =
    writing || checkIn
      ? (tx
          .select({ n: count() })
          .from(eventAttendance)
          .where(eq(eventAttendance.eventId, event.id))
          .get()?.n ?? 0)
      : null;
  return {
    rolesOpen: !ended,
    nextBoundaryInMs,
    checkIn,
    checkInCount: checkIn ? countAtDoor : null,
    wrapCount: writing ? countAtDoor : null,
    wrapUp,
  };
}

export function recordAttendance(
  tx: Transaction,
  event: Event,
  actor: Member,
  change: Attendance,
  now: Date,
) {
  if (!canTick(tx, event, actor)) return 'forbidden';
  if (!windowFor(tx, event, now).open) return 'closed';
  const signup = tx
    .select({ member: signups.memberId })
    .from(signups)
    .where(and(confirmed(event.id), eq(signups.memberId, change.attendee)))
    .get();
  if (!signup) return 'missing';
  if (change.present)
    tx.insert(eventAttendance)
      .values({ eventId: event.id, memberId: change.attendee })
      .onConflictDoNothing()
      .run();
  else
    tx.delete(eventAttendance)
      .where(
        and(eq(eventAttendance.eventId, event.id), eq(eventAttendance.memberId, change.attendee)),
      )
      .run();
}

/** The report, feed source and ledger rows commit in the same chapter transaction. */
export function publishWrap(tx: Transaction, event: Event, report: Wrap, now: Date) {
  if (now < event.endsAt || event.importedAttendance !== null) return 'closed';
  const existing = tx.select().from(eventWraps).where(eq(eventWraps.eventId, event.id)).get();
  const { attended, worked, change } = report;
  if (existing)
    return existing.attended === attended &&
      existing.worked === worked &&
      existing.change === change
      ? undefined
      : 'published';
  tx.insert(eventWraps)
    .values({ eventId: event.id, attended, worked, change, publishedAt: now })
    .run();
  const holders = tx
    .selectDistinct({ id: eventRoles.holderId })
    .from(eventRoles)
    .where(and(eq(eventRoles.eventId, event.id), isNotNull(eventRoles.holderId)))
    .all();
  for (const { id } of holders)
    if (id)
      credit(
        tx,
        { memberId: id, kind: 'event-crew', amount: eventCrewXp, eventId: event.id, taskId: null },
        now,
      );
}
