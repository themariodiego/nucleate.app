import {
  can,
  canBecome,
  canBeWritten,
  dateIn,
  isOffBoard,
  mostHeld,
  type NewTask,
  type Task,
  type TaskChange,
  type TaskRefused,
  type Tasks,
} from '@nucleate/shared';
import { and, desc, eq, ne, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive, seen, seenColumns } from './members';
import { tell } from './notifications';
import { members, photos, playbooks, taskEvents, tasks, teams } from './schema';
import { settingsForTasks } from './settings';

type Member = typeof members.$inferSelect;
type Row = typeof tasks.$inferSelect;

/** What writing a task answers: the task as it is now, why it was not written, or nothing for a member who may not. */
export type TaskAnswer = Task | TaskRefused | { refused: 'noTask' } | undefined;

/** A member's name in the chapter, which they keep when they are paused or removed. */
const nameOf = (tx: Transaction, memberId: string) =>
  tx.select({ name: members.name }).from(members).where(eq(members.id, memberId)).get()?.name ?? '';

/** Who last gave a task back, and why: the newest of its events that says so. */
function givenBack(tx: Transaction, taskId: string) {
  const last = tx
    .select({ memberId: taskEvents.memberId, reason: taskEvents.detail })
    .from(taskEvents)
    .where(and(eq(taskEvents.taskId, taskId), eq(taskEvents.kind, 'given-back')))
    .orderBy(desc(taskEvents.createdAt), desc(sql`${taskEvents}.rowid`))
    .get();
  return last ? { by: nameOf(tx, last.memberId), reason: last.reason } : null;
}

/**
 * Who holds a task, as the other members see a member (`seen`, the one projection): by name and
 * photo, where a paused member's photo is served to nobody and so named to nobody. The name stays
 * while they are paused or removed, for what they hold.
 */
function holderOf(tx: Transaction, holderId: string) {
  const row = tx
    .select(seenColumns)
    .from(members)
    .leftJoin(photos, eq(photos.memberId, members.id))
    .where(eq(members.id, holderId))
    .get();
  if (!row) return null;
  const { id, name, photo } = seen(false)(row);
  return { id, name, photo };
}

/**
 * A task as a member is told it: what it says and where it stands, who suggested it by the name
 * they have in the chapter, which a member keeps when they are paused or removed, and whether
 * that was the member who reads it; who holds it while it is in progress, by name and photo; and,
 * while it is open, who last gave it back and why.
 */
function told(tx: Transaction, row: Row, reader: Member): Task {
  const { id, title, why, done, teamId, size, due, playbookId, state, example } = row;
  const suggestedBy = row.suggestedBy ? nameOf(tx, row.suggestedBy) : null;
  const holder = row.holderId ? holderOf(tx, row.holderId) : null;
  const said = { id, title, why, done, teamId, size, due, playbookId, state, example };
  return {
    ...said,
    suggestedBy,
    yours: row.suggestedBy === reader.id,
    holder: state === 'in progress' ? holder : null,
    givenBack: state === 'open' ? givenBack(tx, id) : null,
  };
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
 * may become (`canBeWritten`): one that was published or decided on meanwhile is `moved`, and is
 * not written over, and so is one on the board, whatever its holder does with it. A decision
 * against a suggestion is kept with who made it and when; deciding against one that is declined
 * already changes nothing and answers as the first time did. A member whose suggestion somebody
 * else publishes is told so (story 3.3).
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
  if (!canBeWritten(before.state, asked.state)) return { refused: 'moved' };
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
  if (asked.state === 'open' && before.suggestedBy && before.suggestedBy !== actor.id) {
    tell(tx, before.suggestedBy, 'published', id, actor.id, now);
  }
  return told(tx, { ...before, ...change }, actor);
}

/** A task on the board, by its id, for a move: one that is not there, or not on the board, is no task to anybody who moves one. */
const onBoard = (tx: Transaction, id: string) => {
  const row = tx.select().from(tasks).where(eq(tasks.id, id)).get();
  return row && !isOffBoard(row.state) ? row : undefined;
};

/** One thing that happened to a task, written in the transaction that did it. */
const happened = (
  tx: Transaction,
  taskId: string,
  memberId: string,
  kind: (typeof taskEvents.$inferInsert)['kind'],
  detail: string,
  now: Date,
) => {
  const event = { id: crypto.randomUUID(), taskId, memberId, kind, detail, createdAt: now };
  tx.insert(taskEvents).values(event).run();
};

/** How many tasks a member holds: what a claim or an assignment counts against `mostHeld`. */
const heldBy = (tx: Transaction, memberId: string) =>
  tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.holderId, memberId), eq(tasks.state, 'in progress')))
    .all().length;

/** What a task's row becomes in a member's hands, and out of them. */
const heldFrom = (holderId: string, now: Date) => ({
  state: 'in progress' as const,
  holderId,
  heldAt: now,
  updatedAt: now,
});
const freed = (now: Date) => ({
  state: 'open' as const,
  holderId: null,
  heldAt: null,
  updatedAt: now,
});

/**
 * Puts an open task into `holder`'s hands, for `actor` who claims it or assigns it (story 3.3).
 * One that is not open any more has `gone`: to whoever claimed it or was given it a moment
 * before, or on to review. A holder of `mostHeld` tasks takes no more (`holdLimit`). Written in
 * one transaction, so that of two who claim at one moment the second finds it gone.
 */
function takeUp(
  tx: Transaction,
  actor: Member,
  before: Row,
  holder: Member,
  kind: 'claimed' | 'assigned',
  now: Date,
): TaskAnswer {
  if (!canBecome(before.state, 'in progress')) return { refused: 'gone' };
  if (heldBy(tx, holder.id) >= mostHeld) return { refused: 'holdLimit' };
  const change = heldFrom(holder.id, now);
  tx.update(tasks).set(change).where(eq(tasks.id, before.id)).run();
  happened(tx, before.id, actor.id, kind, kind === 'assigned' ? holder.id : '', now);
  return told(tx, { ...before, ...change }, actor);
}

/** Claims an open task for the member who asks: every member may, up to `mostHeld` at a time. */
export function claimTask(tx: Transaction, actor: Member, id: string, now: Date): TaskAnswer {
  const before = onBoard(tx, id);
  return before ? takeUp(tx, actor, before, actor, 'claimed', now) : { refused: 'noTask' };
}

/**
 * Gives a task to a member to hold, for a member who may assign tasks (the one permissions
 * function) and nothing for anybody else. The member is one of the chapter's who can open it and
 * has said their name, or `noMember`; they are told, unless they assigned it to themselves. A
 * task somebody else holds is taken from them first (answer A36), with a reason said, else
 * `noReason`: it is given back on their behalf and then given on, two moves of the table in one
 * transaction, and the former holder is told to whom it went. Nothing is taken from anybody when
 * the new holder holds `mostHeld` already.
 */
export function assignTask(
  tx: Transaction,
  actor: Member,
  id: string,
  memberId: string,
  reason: string | undefined,
  now: Date,
): TaskAnswer {
  if (!can(actor, 'assign-tasks')) return undefined;
  const shown = and(eq(members.id, memberId), isActive, ne(members.name, ''));
  const holder = tx.select().from(members).where(shown).get();
  if (!holder) return { refused: 'noMember' };
  const before = onBoard(tx, id);
  if (!before) return { refused: 'noTask' };
  const taken = before.state === 'in progress' && before.holderId;
  if (taken) {
    if (taken === holder.id || !canBecome(before.state, 'open')) return { refused: 'gone' };
    if (reason === undefined) return { refused: 'noReason' };
    if (heldBy(tx, holder.id) >= mostHeld) return { refused: 'holdLimit' };
    tx.update(tasks).set(freed(now)).where(eq(tasks.id, id)).run();
    happened(tx, id, actor.id, 'given-back', reason, now);
    tell(tx, taken, 'reassigned', id, actor.id, now, holder.id);
  }
  const answer = takeUp(
    tx,
    actor,
    { ...before, ...(taken && freed(now)) },
    holder,
    'assigned',
    now,
  );
  if (answer && !('refused' in answer) && holder.id !== actor.id) {
    tell(tx, holder.id, 'assigned', id, actor.id, now);
  }
  return answer;
}

/**
 * Gives a task back with a reason, which is kept with the task for whoever takes it next: it is
 * open again. For the member who holds it, and (answer A36) for a member who may assign tasks,
 * on the holder's behalf, who is then told. Nothing for anybody else, which is asked before the
 * task is looked at; one that is not in progress any more is `moved`.
 */
export function giveBackTask(
  tx: Transaction,
  actor: Member,
  id: string,
  reason: string,
  now: Date,
): TaskAnswer {
  const before = onBoard(tx, id);
  if (!before) return { refused: 'noTask' };
  const holds = before.holderId === actor.id;
  if (!holds && !can(actor, 'assign-tasks')) return undefined;
  if (!canBecome(before.state, 'open')) return { refused: 'moved' };
  const change = freed(now);
  tx.update(tasks).set(change).where(eq(tasks.id, id)).run();
  happened(tx, id, actor.id, 'given-back', reason, now);
  if (!holds && before.holderId) tell(tx, before.holderId, 'taken-back', id, actor.id, now);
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
