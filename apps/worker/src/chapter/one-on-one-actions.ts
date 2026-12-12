import { can, heldStates, mostHeld } from '@nucleate/shared';
import type {
  ActionItemToTask,
  NewOneOnOneActionItem,
  OneOnOneDetail,
  OneOnOneRefusal,
} from '@nucleate/shared/one-on-ones';
import { and, eq, inArray } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive } from './members';
import { oneOnOneDetailFor, ownOneOnOne, type MemberRow, type OneOnOneRow } from './one-on-ones';
import { members, oneOnOneActionItems, oneOnOnes, tasks } from './schema';
import { assignTask, startTask } from './tasks';

/** Adds an action item to a 1:1 (idempotent under the client-generated id). */
export function addOneOnOneActionItem(
  tx: Transaction,
  actor: MemberRow,
  id: string,
  asked: NewOneOnOneActionItem,
  now: Date,
): OneOnOneDetail | { refused: OneOnOneRefusal } | undefined {
  const row = ownOneOnOne(tx, actor, id);
  if (!row) return undefined;
  const existing = tx
    .select()
    .from(oneOnOneActionItems)
    .where(eq(oneOnOneActionItems.id, asked.id))
    .get();
  if (existing) {
    return existing.oneOnOneId === row.id && existing.text === asked.text
      ? oneOnOneDetailFor(tx, actor, row.id)
      : { refused: 'changed' };
  }
  tx.insert(oneOnOneActionItems)
    .values({
      id: asked.id,
      oneOnOneId: row.id,
      text: asked.text,
      createdById: actor.id,
      createdAt: now,
    })
    .run();
  tx.update(oneOnOnes).set({ updatedAt: now }).where(eq(oneOnOnes.id, row.id)).run();
  return oneOnOneDetailFor(tx, actor, row.id);
}

/** Removes an action item from a 1:1. A task already created from it stays on the board. */
export function removeOneOnOneActionItem(
  tx: Transaction,
  actor: MemberRow,
  id: string,
  itemId: string,
  now: Date,
): OneOnOneDetail | undefined {
  const row = ownOneOnOne(tx, actor, id);
  if (!row) return undefined;
  const deleted = tx
    .delete(oneOnOneActionItems)
    .where(and(eq(oneOnOneActionItems.id, itemId), eq(oneOnOneActionItems.oneOnOneId, row.id)))
    .returning({ id: oneOnOneActionItems.id })
    .get();
  if (!deleted) return undefined;
  tx.update(oneOnOnes).set({ updatedAt: now }).where(eq(oneOnOnes.id, row.id)).run();
  return oneOnOneDetailFor(tx, actor, row.id);
}

function checkAssignee(
  tx: Transaction,
  actor: MemberRow,
  row: OneOnOneRow,
  assigneeId: string,
): OneOnOneRefusal | undefined {
  if (!can(actor, 'assign-tasks') || (assigneeId !== row.leadId && assigneeId !== row.memberId)) {
    return 'noAssignee';
  }
  const target = tx
    .select({ id: members.id, name: members.name })
    .from(members)
    .where(and(eq(members.id, assigneeId), isActive))
    .get();
  if (!target?.name) return 'noAssignee';
  const held = tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.holderId, assigneeId), inArray(tasks.state, heldStates)))
    .all().length;
  return held >= mostHeld ? 'holdLimit' : undefined;
}

/** Sentinel thrown inside a transaction so SQLite rolls back a created task on assign refusal. */
export class OneOnOneRollback extends Error {
  constructor(readonly refused: OneOnOneRefusal) {
    super(refused);
  }
}

/** Turns an action item into a real chapter task, linked back so retries never duplicate it. */
export function turnActionItemIntoTask(
  tx: Transaction,
  actor: MemberRow,
  id: string,
  itemId: string,
  asked: ActionItemToTask,
  now: Date,
): { detail: OneOnOneDetail; onBoard: boolean } | { refused: OneOnOneRefusal } | undefined {
  const row = ownOneOnOne(tx, actor, id);
  if (!row) return undefined;
  const item = tx
    .select()
    .from(oneOnOneActionItems)
    .where(and(eq(oneOnOneActionItems.id, itemId), eq(oneOnOneActionItems.oneOnOneId, row.id)))
    .get();
  if (!item) return undefined;
  if (item.taskId) {
    if (item.taskRequestId === asked.requestId) {
      const detail = oneOnOneDetailFor(tx, actor, row.id);
      return detail ? { detail, onBoard: false } : undefined;
    }
    return { refused: 'alreadyTask' };
  }
  const mayPublish = can(actor, 'publish-tasks');
  if (mayPublish) {
    if (!asked.why || !asked.done) return { refused: 'neededToPublish' };
    if (asked.assigneeId !== null) {
      const refused = checkAssignee(tx, actor, row, asked.assigneeId);
      if (refused) return { refused };
    }
  } else if (asked.assigneeId !== null) {
    return { refused: 'noAssignee' };
  }
  const created = startTask(
    tx,
    actor,
    {
      title: asked.title,
      why: asked.why,
      done: asked.done,
      size: asked.size,
      due: asked.due,
      teamId: null,
      playbookId: null,
      state: mayPublish ? 'open' : 'suggested',
    },
    now,
    { fromOneOnOne: true },
  );
  if (!created || 'refused' in created) return { refused: 'changed' };
  if (mayPublish && asked.assigneeId) {
    const assigned = assignTask(tx, actor, created.id, asked.assigneeId, undefined, now);
    if (!assigned || 'refused' in assigned) throw new OneOnOneRollback('holdLimit');
  }
  tx.update(oneOnOneActionItems)
    .set({ taskId: created.id, taskRequestId: asked.requestId })
    .where(eq(oneOnOneActionItems.id, item.id))
    .run();
  tx.update(oneOnOnes).set({ updatedAt: now }).where(eq(oneOnOnes.id, row.id)).run();
  const detail = oneOnOneDetailFor(tx, actor, row.id);
  return detail ? { detail, onBoard: mayPublish } : undefined;
}
