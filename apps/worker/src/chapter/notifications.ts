import type { Notifications, notificationKinds } from '@nucleate/shared';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { eventNotices } from './event-reminders';
import { queueNotice } from './mail';
import { suggestionNotices } from './playbooks';
import { feedbackStatusNotices } from './app-feedback';
import { feedbackNotices } from './feedback';
import { partnerNotices } from './partner-reminders';
import { questionOf } from './quiet';
import { members, notifications, tasks } from './schema';

type Member = typeof members.$inferSelect;

/**
 * Tells a member one thing (story 3.3, answer A4): what happened to which task, who did it, and,
 * for a task given to somebody else, to whom. Written in the transaction that did it, so that
 * nobody is told of what was not done.
 */
export function tell(
  tx: Transaction,
  memberId: string,
  kind: (typeof notificationKinds)[number],
  taskId: string,
  byId: string,
  now: Date,
  toId: string | null = null,
): void {
  const row = { id: crypto.randomUUID(), memberId, kind, taskId, byId, toId, createdAt: now };
  tx.insert(notifications).values(row).run();
  queueNotice(tx, row);
}

/**
 * Nudges a member about a task they hold (story 3.7): that it is due in two days or today, or the
 * question whether they are still on it. Nobody's doing, so the row names its member as `byId`,
 * and the sentence leaves it out. Once a day for its task and kind, held by the table's unique
 * index: written a second time the same day, it writes nothing. Whether it was written.
 */
export function nudge(
  tx: Transaction,
  memberId: string,
  kind: 'due-soon' | 'due-today' | 'quiet',
  taskId: string,
  day: string,
  now: Date,
): boolean {
  const row = {
    id: crypto.randomUUID(),
    memberId,
    kind,
    taskId,
    byId: memberId,
    day,
    createdAt: now,
  };
  return tx.insert(notifications).values(row).onConflictDoNothing().returning().all().length > 0;
}

/** How many of a member's notifications are told: the newest hundred. */
const most = 100;

/**
 * What a member has been told, newest first: their own rows and nobody else's, each with the
 * task's title as it is now and the name of who did it, which a member keeps when they are
 * paused or removed. A question whether they are still on a task (story 3.7) is `over` once it no
 * longer stands: answered, or the task gone from their hands; it stays listed, and still leads to
 * the task.
 */
export function notificationsFor(tx: Transaction, actor: Member, unread = false): Notifications {
  const rows = tx
    .select({
      id: notifications.id,
      kind: notifications.kind,
      task: tasks,
      by: members.name,
      toId: notifications.toId,
      at: notifications.createdAt,
    })
    .from(notifications)
    .innerJoin(tasks, eq(tasks.id, notifications.taskId))
    .innerJoin(members, eq(members.id, notifications.byId))
    .where(
      and(eq(notifications.memberId, actor.id), unread ? eq(notifications.read, false) : undefined),
    )
    .orderBy(desc(notifications.createdAt), desc(sql`${notifications}.rowid`))
    .limit(most)
    .all();
  // Whom a task went to, by name: one more small query for the few rows that name somebody.
  const nameOf = (memberId: string) =>
    tx.select({ name: members.name }).from(members).where(eq(members.id, memberId)).get()?.name ??
    null;
  const over = (kind: string, task: typeof tasks.$inferSelect, at: Date) =>
    kind === 'quiet' &&
    (task.state !== 'in progress' ||
      task.holderId !== actor.id ||
      questionOf(tx, task)?.getTime() !== at.getTime());
  const taskNotices = rows.map(({ id, kind, task, by, toId, at }) => ({
    id,
    kind,
    task: { id: task.id, title: task.title },
    by,
    to: toId ? nameOf(toId) : null,
    at: at.toISOString(),
    over: over(kind, task, at),
  }));
  return {
    notifications: [
      ...taskNotices,
      ...eventNotices(tx, actor.id, most, unread),
      ...partnerNotices(tx, actor, most, unread),
      ...suggestionNotices(tx, actor.id, most, unread),
      ...feedbackNotices(tx, actor.id, most, unread),
      ...feedbackStatusNotices(tx, actor.id, most, unread),
    ]
      .sort((a, b) => b.at.localeCompare(a.at))
      .slice(0, most),
  };
}
