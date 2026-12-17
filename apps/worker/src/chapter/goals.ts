import { can, isOnBoard, offBoardStates, type Role } from '@nucleate/shared';
import {
  canAddGoal,
  type Goal,
  type GoalRefusal,
  type Goals,
  type GoalTask,
  type NewGoal,
  type SharedGoal,
  type UpdateGoal,
} from '@nucleate/shared/goals';
import { and, asc, eq, gt, inArray, isNull, lte, ne, notInArray } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive, shownMembers } from './members';
import { goals, goalTasks, members, seasons, tasks } from './schema';

interface Actor {
  id: string;
  role: Role;
}

/** The season running at `now`, or null when none runs. */
const activeSeason = (tx: Transaction, now: Date) =>
  tx
    .select()
    .from(seasons)
    .where(and(lte(seasons.startsAt, now), gt(seasons.endsAt, now)))
    .get() ?? null;

const inSeason = (seasonId: string | null) =>
  seasonId ? eq(goals.seasonId, seasonId) : isNull(goals.seasonId);

const ownGoal = (tx: Transaction, actorId: string, goalId: string) =>
  tx
    .select({ id: goals.id })
    .from(goals)
    .where(and(eq(goals.id, goalId), eq(goals.memberId, actorId)))
    .get();

function boardTasks(tx: Transaction) {
  const rows = tx
    .select({ id: tasks.id, title: tasks.title, state: tasks.state })
    .from(tasks)
    .where(notInArray(tasks.state, offBoardStates))
    .orderBy(asc(tasks.publishedAt), asc(tasks.createdAt), asc(tasks.id))
    .all();
  const list: GoalTask[] = [];
  const byId = new Map<string, GoalTask>();
  for (const row of rows) {
    if (!isOnBoard(row.state)) continue;
    const task: GoalTask = { id: row.id, title: row.title, state: row.state };
    list.push(task);
    byId.set(task.id, task);
  }
  return { list, byId };
}

function linkedByGoal(tx: Transaction, goalIds: string[], byId: Map<string, GoalTask>) {
  const map = new Map<string, GoalTask[]>();
  if (goalIds.length === 0) return map;
  const rows = tx
    .select({ goalId: goalTasks.goalId, taskId: goalTasks.taskId })
    .from(goalTasks)
    .where(inArray(goalTasks.goalId, goalIds))
    .orderBy(asc(goalTasks.createdAt), asc(goalTasks.taskId))
    .all();
  for (const { goalId, taskId } of rows) {
    const task = byId.get(taskId);
    if (!task) continue;
    const bucket = map.get(goalId);
    if (bucket) bucket.push(task);
    else map.set(goalId, [task]);
  }
  return map;
}

/** Season goals payload: own goals, linkable board tasks, and (for leads) shared member goals. */
export function goalsFor(tx: Transaction, actor: Actor, now: Date): Goals {
  const season = activeSeason(tx, now);
  const seasonId = season?.id ?? null;
  const { list: availableTasks, byId } = boardTasks(tx);

  const ownRows = tx
    .select()
    .from(goals)
    .where(and(eq(goals.memberId, actor.id), inSeason(seasonId)))
    .orderBy(asc(goals.createdAt), asc(goals.id))
    .all();
  const sharedRows = can(actor, 'see-shared-goals')
    ? tx
        .select({ goal: goals })
        .from(goals)
        .innerJoin(members, and(eq(members.id, goals.memberId), isActive))
        .where(
          and(inSeason(seasonId), eq(goals.sharedWithLeads, true), ne(goals.memberId, actor.id)),
        )
        .orderBy(asc(members.name), asc(goals.createdAt), asc(goals.id))
        .all()
    : [];
  const links = linkedByGoal(
    tx,
    [...ownRows.map((r) => r.id), ...sharedRows.map(({ goal }) => goal.id)],
    byId,
  );
  const named = shownMembers(
    tx,
    sharedRows.map(({ goal }) => goal.memberId),
  );

  const ownGoals: Goal[] = ownRows.map((row) => ({
    id: row.id,
    title: row.title,
    note: row.note,
    sharedWithLeads: row.sharedWithLeads,
    tasks: links.get(row.id) ?? [],
  }));

  const sharedGoals: SharedGoal[] = sharedRows.map(({ goal }) => ({
    id: goal.id,
    member: named.get(goal.memberId) ?? { id: goal.memberId, name: '', photo: null },
    title: goal.title,
    note: goal.note,
    tasks: links.get(goal.id) ?? [],
  }));

  return {
    memberId: actor.id,
    season: season
      ? { id: season.id, name: season.name, firstDay: season.firstDay, lastDay: season.lastDay }
      : null,
    goals: ownGoals,
    availableTasks,
    sharedGoals,
  };
}

/**
 * Creates a goal with a fresh server-generated `id` and a per-member `(memberId, clientId)`
 * idempotency key; enforces the limit of three per season without leaking another member's goal IDs.
 */
export function createGoal(
  tx: Transaction,
  actor: Actor,
  asked: NewGoal,
  now: Date,
): GoalRefusal | undefined {
  const seasonId = activeSeason(tx, now)?.id ?? null;
  const made = tx
    .select()
    .from(goals)
    .where(and(eq(goals.memberId, actor.id), eq(goals.clientId, asked.id)))
    .get();
  if (made) {
    const same =
      made.seasonId === seasonId &&
      made.title === asked.title &&
      made.note === asked.note &&
      made.sharedWithLeads === asked.sharedWithLeads;
    return same ? undefined : 'changed';
  }
  const current = tx
    .select({ id: goals.id })
    .from(goals)
    .where(and(eq(goals.memberId, actor.id), inSeason(seasonId)))
    .all();
  if (!canAddGoal(current.length)) return 'limit';
  tx.insert(goals)
    .values({
      id: crypto.randomUUID(),
      memberId: actor.id,
      clientId: asked.id,
      seasonId,
      title: asked.title,
      note: asked.note,
      sharedWithLeads: asked.sharedWithLeads,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return undefined;
}

/** Updates one of the member's own goals. Returns false when missing or owned by someone else. */
export function updateGoal(
  tx: Transaction,
  actor: Actor,
  goalId: string,
  change: UpdateGoal,
  now: Date,
): boolean {
  if (!ownGoal(tx, actor.id, goalId)) return false;
  tx.update(goals)
    .set({
      ...(change.title !== undefined && { title: change.title }),
      ...(change.note !== undefined && { note: change.note }),
      ...(change.sharedWithLeads !== undefined && { sharedWithLeads: change.sharedWithLeads }),
      updatedAt: now,
    })
    .where(eq(goals.id, goalId))
    .run();
  return true;
}

/** Deletes one of the member's own goals and its task links. */
export function deleteGoal(tx: Transaction, actor: Actor, goalId: string): boolean {
  if (!ownGoal(tx, actor.id, goalId)) return false;
  tx.delete(goalTasks).where(eq(goalTasks.goalId, goalId)).run();
  tx.delete(goals).where(eq(goals.id, goalId)).run();
  return true;
}

/** Links an on-board task to one of the member's own goals (idempotent). */
export function linkGoalTask(
  tx: Transaction,
  actor: Actor,
  goalId: string,
  taskId: string,
  now: Date,
): boolean {
  if (!ownGoal(tx, actor.id, goalId)) return false;
  const task = tx.select({ state: tasks.state }).from(tasks).where(eq(tasks.id, taskId)).get();
  if (!task || !isOnBoard(task.state)) return false;
  tx.insert(goalTasks).values({ goalId, taskId, createdAt: now }).onConflictDoNothing().run();
  return true;
}

/** Unlinks a task from one of the member's own goals. */
export function unlinkGoalTask(
  tx: Transaction,
  actor: Actor,
  goalId: string,
  taskId: string,
): boolean {
  if (!ownGoal(tx, actor.id, goalId)) return false;
  tx.delete(goalTasks)
    .where(and(eq(goalTasks.goalId, goalId), eq(goalTasks.taskId, taskId)))
    .run();
  return true;
}

/** Removes all goals and task links for a member removed from the chapter. */
export function clearMemberGoals(tx: Transaction, memberId: string): void {
  const theirs = tx
    .select({ id: goals.id })
    .from(goals)
    .where(eq(goals.memberId, memberId))
    .all()
    .map((row) => row.id);
  if (theirs.length > 0) tx.delete(goalTasks).where(inArray(goalTasks.goalId, theirs)).run();
  tx.delete(goals).where(eq(goals.memberId, memberId)).run();
}
