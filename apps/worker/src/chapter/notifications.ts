import type { Notifications, notificationKinds } from '@nucleate/shared';
import { desc, eq, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { members, notifications, tasks } from './schema';

type Member = typeof members.$inferSelect;

/**
 * Tells a member one thing (story 3.3, answer A4): what happened to which task, and who did it.
 * Written in the transaction that did it, so that nobody is told of what was not done.
 */
export function tell(
  tx: Transaction,
  memberId: string,
  kind: (typeof notificationKinds)[number],
  taskId: string,
  byId: string,
  now: Date,
): void {
  const row = { id: crypto.randomUUID(), memberId, kind, taskId, byId, createdAt: now };
  tx.insert(notifications).values(row).run();
}

/** How many of a member's notifications are told: the newest hundred. */
const most = 100;

/**
 * What a member has been told, newest first: their own rows and nobody else's, each with the
 * task's title as it is now and the name of who did it, which a member keeps when they are
 * paused or removed.
 */
export function notificationsFor(tx: Transaction, actor: Member): Notifications {
  const rows = tx
    .select({
      id: notifications.id,
      kind: notifications.kind,
      taskId: notifications.taskId,
      title: tasks.title,
      by: members.name,
      at: notifications.createdAt,
    })
    .from(notifications)
    .innerJoin(tasks, eq(tasks.id, notifications.taskId))
    .innerJoin(members, eq(members.id, notifications.byId))
    .where(eq(notifications.memberId, actor.id))
    .orderBy(desc(notifications.createdAt), desc(sql`${notifications}.rowid`))
    .limit(most)
    .all();
  return {
    notifications: rows.map(({ id, kind, taskId, title, by, at }) => ({
      id,
      kind,
      task: { id: taskId, title },
      by,
      at: at.toISOString(),
    })),
  };
}
