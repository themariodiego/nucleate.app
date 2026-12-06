import type { Feed, XpKind } from '@nucleate/shared';
import { and, desc, eq, sql, sum } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { events, tasks, xpLedger } from './schema';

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

/** The newest of a ledger's rows first: by when, then by the order written. */
const newestFirst = [desc(xpLedger.createdAt), desc(sql`${xpLedger}.rowid`)];

/** The reader's awards and total, independent of which page of chapter news is open. */
export function awardsFor(tx: Transaction, memberId: string): Pick<Feed, 'xp' | 'mine'> {
  const mine = tx
    .select({
      id: xpLedger.id,
      kind: xpLedger.kind,
      taskId: tasks.id,
      title: tasks.title,
      eventId: events.id,
      eventTitle: events.title,
      xp: xpLedger.amount,
      at: xpLedger.createdAt,
    })
    .from(xpLedger)
    .leftJoin(tasks, eq(tasks.id, xpLedger.taskId))
    .leftJoin(events, eq(events.id, xpLedger.eventId))
    .where(eq(xpLedger.memberId, memberId))
    .orderBy(...newestFirst)
    .limit(personalAwardLimit)
    .all();
  return {
    xp: xpOf(tx, memberId),
    mine: mine.map(({ id, kind, taskId, title, eventId, eventTitle, xp, at }) => {
      const row = { id, xp, at: at.toISOString() };
      if (kind === 'event-crew') {
        if (eventId === null || eventTitle === null) throw new Error('Crew award has no event.');
        return { ...row, kind, event: { id: eventId, title: eventTitle } };
      }
      if (kind === 'onboarding') return { ...row, kind };
      if (taskId === null || title === null) throw new Error('Task award has no task.');
      return { ...row, kind, task: { id: taskId, title } };
    }),
  };
}
