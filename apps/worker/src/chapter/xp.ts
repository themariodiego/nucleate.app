import {
  addDays,
  dateIn,
  firstInstantOfDate,
  type Award,
  type Feed,
  type XpKind,
} from '@nucleate/shared';
import {
  focusXpOf,
  type XpCorrection,
  type XpCorrectionRefusal,
  type XpHistory,
} from '@nucleate/shared/xp-history';
import { and, desc, eq, gte, lt, ne, sql, sum } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { auditLog, events, focusSessions, members, tasks, xpLedger } from './schema';
import { settingsForWeek } from './settings';

/**
 * Awards XP to a member (story 3.5; `docs/GAMIFICATION.md`): one row of the ledger, written in the
 * transaction that earned it. A task earns a member each kind once, which the ledger's own unique
 * index holds: a second award of the same kind for the same task writes nothing, so a review that
 * is made twice, or an approval after a send-back, never credits twice.
 */
export function credit(
  tx: Transaction,
  award: {
    memberId: string;
    amount: number;
    kind: XpKind;
    taskId: string | null;
    eventId?: string;
    /** A correction's own: the id its page made, the lead who made it and their reason. */
    id?: string;
    byId?: string;
    reason?: string;
  },
  now: Date,
): void {
  tx.insert(xpLedger)
    .values({ id: crypto.randomUUID(), ...award, createdAt: now })
    .onConflictDoNothing()
    .run();
}

/** A member's XP so far: the sum of their ledger, which is the only place it is kept. */
export function xpOf(tx: Transaction, memberId: string): number {
  const total = tx
    .select({ total: sum(xpLedger.amount) })
    .from(xpLedger)
    .where(eq(xpLedger.memberId, memberId))
    .get()?.total;
  return Number(total ?? 0);
}

/** What was approved, for the task's page: who approved it and when, and the XP it earned. */
export function approvedXpOf(tx: Transaction, taskId: string): number {
  const award = tx
    .select({ amount: xpLedger.amount })
    .from(xpLedger)
    .where(and(eq(xpLedger.taskId, taskId), eq(xpLedger.kind, 'task-approved')))
    .get();
  return award?.amount ?? 0;
}

/** The first feed response includes up to 100 of the reader's own awards. */
const personalAwardLimit = 100;
/** A page of a member's history. */
const historyPage = 50;

/** The newest of a ledger's rows first: by when, then by the order written. */
const newestFirst = [desc(xpLedger.createdAt), desc(sql`${xpLedger}.rowid`)];

/**
 * A member's own entries, newest first, each with what earned it: the task or the event, and for
 * a correction the lead who made it, by name, and their reason. `before` is the place of the last
 * entry of the page before (`xpCursorSchema`).
 */
function entriesOf(tx: Transaction, memberId: string, limit: number, before?: string) {
  const [at, place] = before?.split('|').map(Number) ?? [];
  const older = before
    ? sql`(${xpLedger.createdAt}, ${xpLedger}.rowid) < (${at}, ${place})`
    : undefined;
  const rows = tx
    .select({
      place: sql<number>`${xpLedger}.rowid`,
      id: xpLedger.id,
      kind: xpLedger.kind,
      taskId: tasks.id,
      title: tasks.title,
      eventId: events.id,
      eventTitle: events.title,
      xp: xpLedger.amount,
      at: xpLedger.createdAt,
      by: members.name,
      reason: xpLedger.reason,
    })
    .from(xpLedger)
    .leftJoin(tasks, eq(tasks.id, xpLedger.taskId))
    .leftJoin(events, eq(events.id, xpLedger.eventId))
    .leftJoin(members, eq(members.id, xpLedger.byId))
    .where(and(eq(xpLedger.memberId, memberId), older))
    .orderBy(...newestFirst)
    .limit(limit)
    .all();
  return rows.map(({ place, id, kind, taskId, title, eventId, eventTitle, xp, at, by, reason }) => {
    const row = { id, xp, at: at.toISOString() };
    const award = (): Award => {
      if (kind === 'onboarding' || kind === 'focus') return { ...row, kind };
      if (kind === 'correction') {
        if (by === null) throw new Error('Correction has no lead.');
        return { ...row, kind, by, reason };
      }
      if (kind === 'event-crew') {
        if (eventId === null || eventTitle === null) throw new Error('Crew award has no event.');
        return { ...row, kind, event: { id: eventId, title: eventTitle } };
      }
      if (taskId === null || title === null) throw new Error('Task award has no task.');
      return { ...row, kind, task: { id: taskId, title } };
    };
    return { cursor: `${at.getTime()}|${place}`, award: award() };
  });
}

/** The reader's awards and total, independent of which page of chapter news is open. */
export function awardsFor(tx: Transaction, memberId: string): Pick<Feed, 'xp' | 'mine'> {
  const mine = entriesOf(tx, memberId, personalAwardLimit).map(({ award }) => award);
  return { xp: xpOf(tx, memberId), mine };
}

/**
 * A member's own XP history (story 8.1): their total and a page of their ledger, newest first,
 * with where the page before these starts. It is handed the member who asks, and reads their rows
 * alone: no address names a member, so nobody is told anybody else's history, a lead included.
 */
export function historyFor(tx: Transaction, memberId: string, before?: string): XpHistory {
  const rows = entriesOf(tx, memberId, historyPage + 1, before);
  const shown = rows.slice(0, historyPage);
  return {
    memberId,
    xp: xpOf(tx, memberId),
    entries: shown.map(({ award }) => award),
    next: rows.length > historyPage ? (shown.at(-1)?.cursor ?? null) : null,
  };
}

/**
 * Gives a member what their focus time of today has earned and their ledger does not hold yet
 * (story 8.1; `focusXpOf`). A day is the chapter's own, by its clock. Its focus time is that of
 * the sessions recorded on it, which is the day they ended, each in whole minutes as "My week"
 * counts a session; its XP is one for each ten minutes of that, and never more than six. So the
 * end of a session writes one row at most, with what the day has earned since the row before, and
 * asking again writes nothing: a day's rows never come to more than the rule gives.
 */
export function creditFocus(tx: Transaction, memberId: string, now: Date): void {
  const { timeZone } = settingsForWeek(tx);
  const today = dateIn(now, timeZone);
  const from = firstInstantOfDate(today, timeZone);
  const until = firstInstantOfDate(addDays(today, 1), timeZone);
  const minutes = tx
    .select({ sum: sum(sql`${focusSessions.workedSeconds} / 60`) })
    .from(focusSessions)
    .where(
      and(
        eq(focusSessions.memberId, memberId),
        gte(focusSessions.endedAt, from),
        lt(focusSessions.endedAt, until),
      ),
    )
    .get()?.sum;
  const held = tx
    .select({ sum: sum(xpLedger.amount) })
    .from(xpLedger)
    .where(
      and(
        eq(xpLedger.memberId, memberId),
        eq(xpLedger.kind, 'focus'),
        gte(xpLedger.createdAt, from),
        lt(xpLedger.createdAt, until),
      ),
    )
    .get()?.sum;
  const amount = focusXpOf(Number(minutes ?? 0)) - Number(held ?? 0);
  if (amount > 0) credit(tx, { memberId, amount, kind: 'focus', taskId: null }, now);
}

/**
 * A lead's correction of another member's XP (story 8.1): one row of the member's ledger, under
 * the id the lead's page made, with the lead and their reason, which the member reads. Nothing for
 * a member who is not here: one who was removed, or who has not said their name. Who may is the
 * one permissions function's answer, asked before this. What is asked is written whatever the
 * member holds, so that a total may go under nought: nothing a lead is told depends on a member's
 * XP, which is theirs alone (review 1, `docs/SECURITY_PRIVACY.md`). Each is listed in the
 * chapter's history, for its leads. A correction that arrives twice is the one that was made: it
 * answers what the ledger holds under its id and writes nothing; under its id with other words it
 * is refused, since what was asked is not what was made.
 */
export function correctXp(
  tx: Transaction,
  lead: { id: string },
  memberId: string,
  id: string,
  asked: XpCorrection,
  now: Date,
): XpCorrection | { refused: XpCorrectionRefusal } | undefined {
  const here = and(eq(members.id, memberId), ne(members.status, 'removed'), ne(members.name, ''));
  if (!tx.select({ id: members.id }).from(members).where(here).get()) return undefined;
  const made = tx.select().from(xpLedger).where(eq(xpLedger.id, id)).get();
  if (made) {
    const theirs = made.kind === 'correction' && made.memberId === memberId;
    if (!theirs || made.byId !== lead.id) return undefined;
    const same = made.amount === asked.xp && made.reason === asked.reason;
    return same ? asked : { refused: 'changed' };
  }
  const { xp: amount, reason } = asked;
  credit(
    tx,
    { id, memberId, amount, kind: 'correction', taskId: null, byId: lead.id, reason },
    now,
  );
  // Listed in the chapter's history, which its leads read: a correction is never one lead's alone.
  tx.insert(auditLog)
    .values({
      ...{ id: crypto.randomUUID(), memberId: lead.id, kind: 'xp-corrected' },
      ...{ detail: { correctionId: id }, createdAt: now },
    })
    .run();
  return asked;
}
