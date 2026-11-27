import { and, desc, eq, gt, gte, max, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { comments, notifications, taskEvents, tasks } from './schema';

type Row = typeof tasks.$inferSelect;

/**
 * When anything last happened to a held task (story 3.7): its holder taking it, the newest of its
 * events and the newest of its comments, whichever is latest. What "quiet" is measured from.
 */
export function lastActivityOf(tx: Transaction, row: Row): Date {
  const newest = (table: typeof taskEvents | typeof comments) =>
    tx
      .select({ at: max(table.createdAt) })
      .from(table)
      .where(eq(table.taskId, row.id))
      .get()?.at;
  const moments = [row.heldAt ?? row.createdAt, newest(taskEvents), newest(comments)].flatMap(
    (moment) => (moment ? [new Date(moment).getTime()] : []),
  );
  return new Date(Math.max(...moments));
}

/**
 * When the holder of a task was asked whether they are still on it, while the question stands:
 * the newest quiet nudge to them after anything last happened to the task (a question comes a
 * week after the activity, so one at the very moment of a claim is an earlier hold's), and from
 * the end of any snooze on (a question snoozed is asked again as the snooze ends). Nothing while
 * no question stands.
 */
export function questionOf(
  tx: Transaction,
  row: Row,
  since = lastActivityOf(tx, row),
): Date | null {
  const asked = tx
    .select({ at: notifications.createdAt })
    .from(notifications)
    .where(
      and(
        eq(notifications.taskId, row.id),
        eq(notifications.memberId, row.holderId ?? ''),
        eq(notifications.kind, 'quiet'),
        gt(notifications.createdAt, since),
        gte(notifications.createdAt, row.snoozedUntil ?? since),
      ),
    )
    .orderBy(desc(notifications.createdAt), desc(sql`${notifications}.rowid`))
    .get();
  return asked?.at ?? null;
}
