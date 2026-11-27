import type { Feed, XpKind } from '@nucleate/shared';
import { and, desc, eq, sql, sum } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { seen, seenColumns } from './members';
import { members, photos, tasks, xpLedger } from './schema';

type Member = typeof members.$inferSelect;

/**
 * Awards XP to a member (story 3.5; `docs/GAMIFICATION.md`): one row of the ledger, written in the
 * transaction that earned it. A task earns a member each kind once, which the ledger's own unique
 * index holds: a second award of the same kind for the same task writes nothing, so a review that
 * is made twice, or an approval after a send-back, never credits twice.
 */
export function credit(
  tx: Transaction,
  award: { memberId: string; amount: number; kind: XpKind; taskId: string },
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

/** How many pieces of finished work the feed tells: the newest hundred. */
const most = 100;

/** The newest of a ledger's rows first: by when, then by the order written. */
const newestFirst = [desc(xpLedger.createdAt), desc(sql`${xpLedger}.rowid`)];

/**
 * The chapter's finished work, for one of its members, with their own XP (answer A4, standing in
 * for Epic 4's feed): every approval in the ledger, newest first, each with the task as it is
 * now and whoever did the work through the one projection of a member, so that a paused member's
 * photo is named to nobody; and the member's own awards, newest first, each with its kind and
 * task, so that no XP of theirs is shown without what earned it. Read from the ledger itself, so
 * that what the feed says somebody earned is what they were credited.
 */
export function feedFor(tx: Transaction, actor: Member): Feed {
  const mine = tx
    .select({
      id: xpLedger.id,
      kind: xpLedger.kind,
      taskId: tasks.id,
      title: tasks.title,
      xp: xpLedger.amount,
      at: xpLedger.createdAt,
    })
    .from(xpLedger)
    .innerJoin(tasks, eq(tasks.id, xpLedger.taskId))
    .where(eq(xpLedger.memberId, actor.id))
    .orderBy(...newestFirst)
    .limit(most)
    .all();
  const rows = tx
    .select({
      entry: xpLedger.id,
      amount: xpLedger.amount,
      at: xpLedger.createdAt,
      taskId: tasks.id,
      title: tasks.title,
      ...seenColumns,
    })
    .from(xpLedger)
    .innerJoin(tasks, eq(tasks.id, xpLedger.taskId))
    .innerJoin(members, eq(members.id, xpLedger.memberId))
    .leftJoin(photos, eq(photos.memberId, members.id))
    .where(eq(xpLedger.kind, 'task-approved'))
    .orderBy(...newestFirst)
    .limit(most)
    .all();
  return {
    xp: xpOf(tx, actor.id),
    mine: mine.map(({ id, kind, taskId, title, xp, at }) => ({
      id,
      kind,
      task: { id: taskId, title },
      xp,
      at: at.toISOString(),
    })),
    items: rows.map(({ entry, amount, at, taskId, title, ...member }) => {
      const { id, name, photo } = seen(false)(member);
      const by = { id, name, photo };
      return { id: entry, by, task: { id: taskId, title }, xp: amount, at: at.toISOString() };
    }),
  };
}
