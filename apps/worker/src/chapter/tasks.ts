import {
  can,
  canBecome,
  dateIn,
  isOffBoard,
  type NewTask,
  type Task,
  type TaskChange,
  type TaskRefused,
  type Tasks,
} from '@nucleate/shared';
import { eq, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { members, playbooks, tasks, teams } from './schema';
import { settingsForTasks } from './settings';

type Member = typeof members.$inferSelect;
type Row = typeof tasks.$inferSelect;

/** What writing a task answers: the task as it is now, why it was not written, or nothing for a member who may not. */
export type TaskAnswer = Task | TaskRefused | { refused: 'noTask' } | undefined;

/**
 * A task as a member is told it: what it says and where it stands, who suggested it by the name
 * they have in the chapter, which a member keeps when they are paused or removed, and whether
 * that was the member who reads it.
 */
function told(tx: Transaction, row: Row, reader: Member): Task {
  const { id, title, why, done, teamId, size, due, playbookId, state, example } = row;
  const { name } = members;
  const suggester =
    row.suggestedBy && tx.select({ name }).from(members).where(eq(members.id, row.suggestedBy));
  const suggestedBy = suggester ? (suggester.get()?.name ?? null) : null;
  const said = { id, title, why, done, teamId, size, due, playbookId, state, example };
  return { ...said, suggestedBy, yours: row.suggestedBy === reader.id };
}

/** When a task came onto the board: a chapter's first three were there from the start, and name no moment. */
const onBoardSince = (row: Row) => (row.publishedAt ?? row.createdAt).getTime();

/**
 * The chapter's tasks, for one of its members (`tasksSchema`): the ones on the board for
 * everybody, the earliest published first; then what is not on the board, newest first: all of it
 * for a member who may publish, and for anybody else their own suggestions alone. A draft is told
 * to nobody else.
 */
export function tasksFor(tx: Transaction, actor: Member): Tasks {
  // Tasks written at one moment, as a chapter's first three are, in the order they were written.
  const rows = tx
    .select()
    .from(tasks)
    .orderBy(tasks.createdAt, sql`${tasks}.rowid`)
    .all();
  const mayPublish = can(actor, 'publish-tasks');
  const theirs = ({ suggestedBy }: Row) => mayPublish || suggestedBy === actor.id;
  const offBoard = rows.filter((row) => isOffBoard(row.state) && theirs(row)).reverse();
  // By when each was published, not written: a draft kept for a week stands after a task
  // published yesterday (the sort is stable, so tasks of one moment keep the order written).
  const onBoard = rows
    .filter(({ state }) => !isOffBoard(state))
    .sort((one, other) => onBoardSince(one) - onBoardSince(other));
  const shown = [...onBoard, ...offBoard];
  return {
    tasks: shown.map((row) => told(tx, row, actor)),
    teams: tx.select({ id: teams.id, name: teams.name }).from(teams).orderBy(teams.nameKey).all(),
    playbooks: tx
      .select({ id: playbooks.id, title: playbooks.title })
      .from(playbooks)
      .orderBy(playbooks.title)
      .all(),
    ...settingsForTasks(tx),
  };
}

/** Why what a task names cannot be kept: its team or its playbook is none of this chapter's. */
function unknownIn(
  tx: Transaction,
  { teamId, playbookId }: Pick<NewTask, 'teamId' | 'playbookId'>,
): TaskRefused | undefined {
  if (teamId && !tx.select().from(teams).where(eq(teams.id, teamId)).get()) {
    return { refused: 'noTeam' };
  }
  const linked = playbookId && tx.select().from(playbooks).where(eq(playbooks.id, playbookId));
  return linked && !linked.get() ? { refused: 'noPlaybook' } : undefined;
}

/** What a task's row gains as it is published: who put it on the board, and when. */
const published = (actor: Member, now: Date) => ({ publishedBy: actor.id, publishedAt: now });

/**
 * Writes a new task. Every member suggests one; a draft and a published task are for a member who
 * may publish, by the one permissions function, and nothing is written for anybody else.
 */
export function startTask(tx: Transaction, actor: Member, asked: NewTask, now: Date): TaskAnswer {
  const suggested = asked.state === 'suggested';
  if (!suggested && !can(actor, 'publish-tasks')) return undefined;
  const refused = unknownIn(tx, asked);
  if (refused) return refused;
  const row = {
    id: crypto.randomUUID(),
    ...asked,
    createdAt: now,
    suggestedBy: suggested ? actor.id : null,
    ...(asked.state === 'open' && published(actor, now)),
  };
  return told(tx, tx.insert(tasks).values(row).returning().get(), actor);
}

/**
 * Changes a task that is not on the board, for a member who may publish: all it says, kept as a
 * draft or published, or the decision against a suggestion. Where the task stands decides what it
 * may become (`canBecome`): one that was published or decided on meanwhile is `moved`, and is not
 * written over. A decision against a suggestion is kept with who made it and when; deciding
 * against one that is declined already changes nothing and answers as the first time did.
 */
export function changeTask(
  tx: Transaction,
  actor: Member,
  id: string,
  asked: TaskChange,
  now: Date,
): TaskAnswer {
  if (!can(actor, 'publish-tasks')) return undefined;
  const before = tx.select().from(tasks).where(eq(tasks.id, id)).get();
  if (!before) return { refused: 'noTask' };
  if (!canBecome(before.state, asked.state)) return { refused: 'moved' };
  if (asked.state === 'declined') {
    // The first decision stands, with who made it and when: a second one writes nothing.
    if (before.state === 'declined') return told(tx, before, actor);
    const decided = { state: asked.state, decidedBy: actor.id, decidedAt: now, updatedAt: now };
    tx.update(tasks).set(decided).where(eq(tasks.id, id)).run();
    return told(tx, { ...before, ...decided }, actor);
  }
  const refused = unknownIn(tx, asked);
  if (refused) return refused;
  const change = { ...asked, updatedAt: now, ...(asked.state === 'open' && published(actor, now)) };
  tx.update(tasks).set(change).where(eq(tasks.id, id)).run();
  return told(tx, { ...before, ...change }, actor);
}

/** A demo chapter's own task, as the demo data writes it: what it says, whose it is and who published it. */
export type DemoTask = Pick<Row, 'id' | 'title' | 'why' | 'done' | 'teamId' | 'publishedBy'>;

/**
 * Writes a demo chapter's task, in the store's one step of loading the demo data: published as
 * the reset runs, of medium size, and due three weeks later, a day of the chapter's calendar.
 */
export function writeDemoTask(tx: Transaction, task: DemoTask, now: Date): void {
  const inThreeWeeks = new Date(now.getTime() + 21 * 24 * 60 * 60 * 1000);
  const due = dateIn(inThreeWeeks, settingsForTasks(tx).timeZone);
  tx.insert(tasks)
    .values({ ...task, due, state: 'open', createdAt: now, publishedAt: now })
    .run();
}
