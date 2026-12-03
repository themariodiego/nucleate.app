import { can, dateIn, eventCrewXp, momentOf } from '@nucleate/shared';
import type { CrewChange } from '@nucleate/shared/crew';
import { and, count, eq, isNotNull } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { eventRoles, events, eventWraps, members, signups } from './schema';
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
    nextBoundary: ended ? null : (begun ? event.endsAt : momentOf(day, 0, zone)).toISOString(),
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
  const { open, ended, nextBoundary } = windowFor(tx, event, now);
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
          .select({ id: members.id, name: members.name, present: signups.present })
          .from(signups)
          .innerJoin(members, eq(members.id, signups.memberId))
          .where(confirmed(event.id))
          .orderBy(members.name, members.id)
          .all()
      : null;
  const writing = ended && !wrapUp && can(actor, 'manage-event-crew', { owner: event.ownerId });
  const wrapCount = writing
    ? (tx
        .select({ n: count() })
        .from(signups)
        .where(and(confirmed(event.id), eq(signups.present, true)))
        .get()?.n ?? 0)
    : null;
  return { rolesOpen: !ended, nextBoundary, checkIn, wrapCount, wrapUp };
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
  const rows = tx
    .update(signups)
    .set({ present: change.present })
    .where(and(confirmed(event.id), eq(signups.memberId, change.attendee)))
    .returning({ id: signups.memberId })
    .all();
  if (!rows.length) return 'missing';
}

/** The report, feed source and ledger rows commit in the same chapter transaction. */
export function publishWrap(tx: Transaction, event: Event, report: Wrap, now: Date) {
  if (now < event.endsAt) return 'closed';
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
