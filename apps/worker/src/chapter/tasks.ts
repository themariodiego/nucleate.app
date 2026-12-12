import { stepDone } from './onboarding';
import {
  can,
  canBecome,
  canBeWritten,
  dateIn,
  fastReviewXp,
  heldStates,
  isFastReview,
  isHeld,
  isOffBoard,
  mostHeld,
  reviewerOf,
  whoMay,
  type NewTask,
  type Submit,
  type Task,
  type TaskChange,
  type TaskRefused,
  type Tasks,
} from '@nucleate/shared';
import { and, desc, eq, inArray, max, ne, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive, shownMember } from './members';
import { tell } from './notifications';
import { questionOf } from './quiet';
import {
  members,
  events,
  eventTasks,
  playbooks,
  submissions,
  taskEvents,
  tasks,
  teamMembers,
  teams,
  xpLedger,
} from './schema';
import { settingsForTasks } from './settings';
import { templatesFor } from './templates';
import { approvedXpOf, credit } from './xp';

type Member = typeof members.$inferSelect;
export type Row = typeof tasks.$inferSelect;

/** What writing a task answers: the task as it is now, why it was not written, or nothing for a member who may not. */
export type TaskAnswer = Task | TaskRefused | { refused: 'noTask' } | undefined;

/** A member's name in the chapter, which they keep when they are paused or removed. */
const nameOf = (tx: Transaction, memberId: string) =>
  tx.select({ name: members.name }).from(members).where(eq(members.id, memberId)).get()?.name ?? '';

type EventKind = (typeof taskEvents.$inferInsert)['kind'];

/** The newest of a task's events, of these kinds or of any. */
function newestEvent(tx: Transaction, taskId: string, ofKind?: EventKind) {
  const ofTask = eq(taskEvents.taskId, taskId);
  return tx
    .select({
      memberId: taskEvents.memberId,
      kind: taskEvents.kind,
      detail: taskEvents.detail,
      at: taskEvents.createdAt,
    })
    .from(taskEvents)
    .where(ofKind ? and(ofTask, eq(taskEvents.kind, ofKind)) : ofTask)
    .orderBy(desc(taskEvents.createdAt), desc(sql`${taskEvents}.rowid`))
    .get();
}

/**
 * Who gave a task back, and why, while that is the last thing that happened to it: the newest
 * event says. A task held anew since and returned to Open by the store (story 3.7) was given back
 * by nobody.
 */
function givenBack(tx: Transaction, taskId: string) {
  const last = newestEvent(tx, taskId);
  if (last?.kind !== 'given-back') return null;
  return { by: nameOf(tx, last.memberId), reason: last.detail };
}

/**
 * The comment a task in progress was sent back with (story 3.5), by whom and when, while nothing
 * has happened to it since: once its holder hands it in again, or gives it back, the comment is
 * history. The newest event says: it is the sending back, or it is not.
 */
function sentBack(tx: Transaction, taskId: string) {
  const last = newestEvent(tx, taskId);
  if (last?.kind !== 'sent-back') return null;
  return { by: nameOf(tx, last.memberId), comment: last.detail, at: last.at.toISOString() };
}

/** Who approved a done task and when, and the XP its holder was credited for it. */
function approved(tx: Transaction, taskId: string) {
  const last = newestEvent(tx, taskId, 'approved');
  const by = last && shownMember(tx, last.memberId);
  return last && by ? { by, xp: approvedXpOf(tx, taskId), at: last.at.toISOString() } : null;
}

/** A member who can review: one who can open the chapter and has said their name. */
const canReview = and(isActive, ne(members.name, ''));

/**
 * Everybody who could review a task today, read once for however many tasks are told (the board
 * reads every held task in one go): each team's coordinator, while they are on the team and can
 * review; the members who may publish now and can review, so that whoever published a task
 * reviews it only while they still may publish (a publisher demoted to member reviews nothing by
 * it); and the leads who can, the longest-standing first.
 */
export interface Reviewers {
  coordinatorOf: Map<string, string>;
  publishers: Set<string>;
  leads: string[];
}
export function reviewers(tx: Transaction): Reviewers {
  const coordinators = tx
    .select({ teamId: teams.id, id: members.id })
    .from(teams)
    .innerJoin(members, eq(members.id, teams.coordinatorId))
    .innerJoin(
      teamMembers,
      and(eq(teamMembers.teamId, teams.id), eq(teamMembers.memberId, members.id)),
    )
    .where(canReview)
    .all();
  const publishers = tx
    .select({ id: members.id })
    .from(members)
    .where(and(canReview, inArray(members.role, [...whoMay('publish-tasks')])))
    .all();
  const leads = tx
    .select({ id: members.id })
    .from(members)
    .where(and(eq(members.role, 'lead'), canReview))
    .orderBy(members.createdAt, sql`${members}.rowid`)
    .all();
  return {
    coordinatorOf: new Map(coordinators.map(({ teamId, id }) => [teamId, id])),
    publishers: new Set(publishers.map(({ id }) => id)),
    leads: leads.map(({ id }) => id),
  };
}

/**
 * Who will review a held task (answer A7, `reviewerOf`), by their id, or nobody: the rule is the
 * shared one, and its candidates are the task's team's coordinator, its publisher and the leads,
 * each as `reviewers` found them.
 */
export const reviewerIdFor = (row: Row, holderId: string, who: Reviewers): string | null =>
  reviewerOf(
    {
      coordinator: row.teamId ? (who.coordinatorOf.get(row.teamId) ?? null) : null,
      publisher: row.publishedBy && who.publishers.has(row.publishedBy) ? row.publishedBy : null,
      leads: who.leads,
    },
    holderId,
  );

/** Who will review a held task, as the members see a member, or null where nobody can be named. */
function reviewerFor(tx: Transaction, row: Row, holderId: string, who: Reviewers) {
  const reviewer = reviewerIdFor(row, holderId, who);
  return reviewer ? shownMember(tx, reviewer) : null;
}

/** What a task in review was handed in with: its newest submission, as it was given. */
function newestSubmission(tx: Transaction, taskId: string) {
  return tx
    .select({
      id: submissions.id,
      note: submissions.note,
      links: submissions.links,
      viaClaude: submissions.viaClaude,
      at: submissions.createdAt,
    })
    .from(submissions)
    .where(eq(submissions.taskId, taskId))
    .orderBy(desc(submissions.createdAt), desc(sql`${submissions}.rowid`))
    .get();
}
function submissionOf(tx: Transaction, taskId: string) {
  const newest = newestSubmission(tx, taskId);
  if (!newest) return null;
  const { note, links, viaClaude, at } = newest;
  return { note, links, at: at.toISOString(), ...(viaClaude && { viaClaude: true }) };
}

/**
 * A task as a member is told it: what it says and where it stands, who suggested it by the name
 * they have in the chapter, which a member keeps when they are paused or removed, and whether
 * that was the member who reads it; while it is held, who holds it, by name and photo, and who
 * will review it; while it is in review, and once it is done, what was handed in; while it is in
 * progress after being sent back, the reviewer's comment; once it is done, who did it and who approved it, for how
 * much XP (story 3.5); while it is open, who last gave it back and why; and while it is in
 * progress (story 3.7), whether its holder has been asked if they are still on it, and until when
 * they snoozed the nudges about it. Who could review is read once for every task told together
 * (`reviewers`).
 */
export function told(
  tx: Transaction,
  row: Row,
  reader: Member,
  who = reviewers(tx),
  event = eventLinks(tx).where(eq(eventTasks.taskId, row.id)).get()?.event ?? null,
): Task {
  const { id, title, why, done, teamId, size, due, playbookId, state, example } = row;
  const suggestedBy = row.suggestedBy ? nameOf(tx, row.suggestedBy) : null;
  const held = isHeld(state) && row.holderId ? row.holderId : null;
  // A done task keeps who did the work, as the row keeps its holder.
  const didIt = held ?? (state === 'done' ? row.holderId : null);
  const said = { id, title, why, done, teamId, size, due, playbookId, state, example };
  return {
    ...said,
    ...(event && { event }),
    suggestedBy,
    yours: row.suggestedBy === reader.id,
    holder: didIt ? shownMember(tx, didIt) : null,
    givenBack: state === 'open' ? givenBack(tx, id) : null,
    reviewer: held ? reviewerFor(tx, row, held, who) : null,
    // What was handed in stays with a done task: the evidence that was reviewed.
    submission: state === 'in review' || state === 'done' ? submissionOf(tx, id) : null,
    sentBack: state === 'in progress' ? sentBack(tx, id) : null,
    approved: state === 'done' ? approved(tx, id) : null,
    asked: state === 'in progress' ? (questionOf(tx, row)?.toISOString() ?? null) : null,
    snoozedUntil: state === 'in progress' ? (row.snoozedUntil?.toISOString() ?? null) : null,
  };
}

/** When a task came onto the board: a chapter's first three were there from the start, and name no moment. */
const onBoardSince = (row: Row) => (row.publishedAt ?? row.createdAt).getTime();

/** When each task that has been handed in was last handed in, by its id: one query for the board. */
function handedInAt(tx: Transaction): Map<string, number> {
  const rows = tx
    .select({ taskId: submissions.taskId, at: max(submissions.createdAt) })
    .from(submissions)
    .groupBy(submissions.taskId)
    .all();
  return new Map(rows.map(({ taskId, at }) => [taskId, at ? new Date(at).getTime() : 0]));
}

/**
 * The chapter's tasks, for one of its members (`tasksSchema`): the ones on the board for
 * everybody, the earliest published first, but for those in review, which stand in the order
 * they were handed in, the oldest first (story 3.5: the work that has waited longest for its
 * review is first); then what is not on the board, newest first: all of it for a member who may
 * publish, and for anybody else their own suggestions alone. A draft is told to nobody else. The
 * chapter's templates (story 3.8) go to a member who may publish, who alone starts a task from one.
 */
export function tasksFor(tx: Transaction, actor: Member): Tasks {
  const linked = new Map(
    eventLinks(tx)
      .all()
      .map((row) => [row.taskId, row.event]),
  );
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
  // The tasks in review take their places among themselves anew, by when each was handed in, the
  // oldest first; every other task keeps its place.
  const handedIn = handedInAt(tx);
  const places = onBoard.flatMap((row, at) => (row.state === 'in review' ? [at] : []));
  const inReview = places
    .map((at) => onBoard[at])
    .filter((row): row is Row => row !== undefined)
    .sort((one, other) => (handedIn.get(one.id) ?? 0) - (handedIn.get(other.id) ?? 0));
  for (const [index, at] of places.entries()) {
    const row = inReview[index];
    if (row) onBoard[at] = row;
  }
  const shown = [...onBoard, ...offBoard];
  const who = reviewers(tx);
  return {
    tasks: shown.map((row) => told(tx, row, actor, who, linked.get(row.id) ?? null)),
    teams: tx.select({ id: teams.id, name: teams.name }).from(teams).orderBy(teams.nameKey).all(),
    playbooks: tx
      .select({ id: playbooks.id, title: playbooks.title })
      .from(playbooks)
      .orderBy(playbooks.title)
      .all(),
    templates: mayPublish ? templatesFor(tx) : [],
    ...settingsForTasks(tx),
  };
}

/** Why what a task, or a template, names cannot be kept: its team or its playbook is none of this chapter's. */
export function unknownIn(
  tx: Transaction,
  { teamId, playbookId }: Pick<NewTask, 'teamId' | 'playbookId'>,
): { refused: 'noTeam' | 'noPlaybook' } | undefined {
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
export function startTask(
  tx: Transaction,
  actor: Member,
  asked: NewTask,
  now: Date,
  options?: { fromOneOnOne?: boolean },
): TaskAnswer {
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
    ...(options?.fromOneOnOne ? { fromOneOnOne: true } : {}),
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

/** A task on the board, by its id, for a move or a comment: one that is not there, or not on the board, is no task to anybody who moves or discusses one. */
export const onBoard = (tx: Transaction, id: string) => {
  const row = tx.select().from(tasks).where(eq(tasks.id, id)).get();
  return row && !isOffBoard(row.state) ? row : undefined;
};

/** One thing that happened to a task, written in the transaction that did it. */
export const happened = (
  tx: Transaction,
  taskId: string,
  memberId: string,
  kind: EventKind,
  detail: string,
  now: Date,
  viaClaude = false,
) => {
  const event = {
    id: crypto.randomUUID(),
    taskId,
    memberId,
    kind,
    detail,
    viaClaude,
    createdAt: now,
  };
  tx.insert(taskEvents).values(event).run();
};

/** How many tasks a member holds, in progress or in review: what a claim or an assignment counts against `mostHeld`. */
const heldBy = (tx: Transaction, memberId: string) =>
  tx
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(eq(tasks.holderId, memberId), inArray(tasks.state, heldStates)))
    .all().length;

/** What a task's row becomes in a member's hands, and out of them: a snooze goes with the hold it was for. */
const heldFrom = (holderId: string, now: Date) => ({
  state: 'in progress' as const,
  holderId,
  heldAt: now,
  updatedAt: now,
});
export const freed = (now: Date) => ({
  state: 'open' as const,
  holderId: null,
  heldAt: null,
  snoozedUntil: null,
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
  viaClaude = false,
): TaskAnswer {
  // The move is `open → in progress`, and that one alone: a task in review goes to in progress too,
  // by being sent back, which is no claim.
  if (before.state !== 'open' || !canBecome(before.state, 'in progress')) {
    return { refused: 'gone' };
  }
  if (heldBy(tx, holder.id) >= mostHeld) return { refused: 'holdLimit' };
  const change = heldFrom(holder.id, now);
  tx.update(tasks).set(change).where(eq(tasks.id, before.id)).run();
  if (kind === 'claimed') stepDone(tx, actor.id, 'claim', now);
  happened(tx, before.id, actor.id, kind, kind === 'assigned' ? holder.id : '', now, viaClaude);
  return told(tx, { ...before, ...change }, actor);
}

/** Claims an open task for the member who asks: every member may, up to `mostHeld` at a time. */
export function claimTask(
  tx: Transaction,
  actor: Member,
  id: string,
  now: Date,
  viaClaude = false,
): TaskAnswer {
  const before = onBoard(tx, id);
  return before
    ? takeUp(tx, actor, before, actor, 'claimed', now, viaClaude)
    : { refused: 'noTask' };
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

/**
 * Hands a task in for review (story 3.4), for the member who holds it and nobody else, which is
 * asked before anything is written: 403 for anybody else, also a lead. What is handed in is the
 * one rule of `submitSchema`, read at the route. The task is in review and stays its holder's;
 * the submission is kept as given, and the move is one event; whoever will review it (answer A7)
 * is told that work waits for them. A task that is not in progress any more is `moved`, so a
 * second submission changes nothing: it can be changed only once the task is sent back (3.5).
 */
export function submitTask(
  tx: Transaction,
  actor: Member,
  id: string,
  asked: Submit,
  now: Date,
  viaClaude = false,
): TaskAnswer {
  const before = onBoard(tx, id);
  if (!before) return { refused: 'noTask' };
  if (before.holderId !== actor.id) return undefined;
  if (!canBecome(before.state, 'in review')) return { refused: 'moved' };
  const submission = {
    id: crypto.randomUUID(),
    taskId: id,
    memberId: actor.id,
    viaClaude,
    createdAt: now,
  };
  tx.insert(submissions)
    .values({ ...submission, ...asked })
    .run();
  const change = { state: 'in review' as const, updatedAt: now };
  tx.update(tasks).set(change).where(eq(tasks.id, id)).run();
  happened(tx, id, actor.id, 'submitted', submission.id, now, viaClaude);
  const who = reviewers(tx);
  const reviewer = reviewerIdFor(before, actor.id, who);
  if (reviewer) tell(tx, reviewer, 'submitted', id, actor.id, now);
  return told(tx, { ...before, ...change }, actor, who);
}

/**
 * Reviews a task that was handed in (story 3.5): approves it, which is `in review → done` of the
 * one table, or sends it back with a comment, `in review → in progress`, into its holder's hands
 * again. Who may is the one permissions function, `can(actor, 'review-tasks', task)`: the task's
 * reviewer by the rule of answer A7 (`reviewerIdFor`), or a lead, and never whoever did the work,
 * whatever their role; anybody else is refused by role, 403, before anything is written, and a
 * task that is not in review any more is `moved`. The move is one event, with the submission's id
 * for an approval and the comment for a send-back, and the holder is told. XP is written in the
 * same transaction, to the ledger and never as a total (`docs/GAMIFICATION.md`): on approval the
 * holder is credited the task's size's XP from the chapter's settings, once; and either way the
 * reviewer is credited `fastReviewXp` where the review comes within `fastReviewHours` of the
 * submission it answers, once for each task, so a send-back and the approval that follows it earn
 * it once.
 */
function reviewTask(
  tx: Transaction,
  actor: Member,
  id: string,
  decision:
    { to: 'done'; kind: 'approved' } | { to: 'in progress'; kind: 'sent-back'; comment: string },
  now: Date,
): TaskAnswer {
  const before = onBoard(tx, id);
  if (!before) return { refused: 'noTask' };
  const who = reviewers(tx);
  // An open task has no holder and so nobody's work to review: the table refuses the move below.
  const holder = before.holderId ?? '';
  const reviewer = holder ? reviewerIdFor(before, holder, who) : null;
  if (!can(actor, 'review-tasks', { holder, reviewer })) return undefined;
  // The move is from `in review`, and from there alone: an open task goes to in progress too, by
  // being claimed, which is no review.
  if (before.state !== 'in review' || !canBecome(before.state, decision.to)) {
    return { refused: 'moved' };
  }
  const submission = newestSubmission(tx, id);
  const change = { state: decision.to, updatedAt: now };
  tx.update(tasks).set(change).where(eq(tasks.id, id)).run();
  const detail = decision.kind === 'approved' ? (submission?.id ?? '') : decision.comment;
  happened(tx, id, actor.id, decision.kind, detail, now);
  if (decision.to === 'done') {
    const amount = settingsForTasks(tx).xp[before.size];
    credit(tx, { memberId: holder, amount, kind: 'task-approved', taskId: id }, now);
  }
  if (submission && isFastReview(submission.at, now)) {
    credit(tx, { memberId: actor.id, amount: fastReviewXp, kind: 'fast-review', taskId: id }, now);
  }
  tell(tx, holder, decision.kind, id, actor.id, now);
  return told(tx, { ...before, ...change }, actor, who);
}

/** Approves a task in review, for its reviewer or a lead who did not do the work: it is done, and its holder is credited its XP. */
export const approveTask = (tx: Transaction, actor: Member, id: string, now: Date): TaskAnswer =>
  reviewTask(tx, actor, id, { to: 'done', kind: 'approved' }, now);

/** Sends a task in review back to its holder with a comment, for its reviewer or a lead who did not do the work. */
export const sendBackTask = (
  tx: Transaction,
  actor: Member,
  id: string,
  comment: string,
  now: Date,
): TaskAnswer => reviewTask(tx, actor, id, { to: 'in progress', kind: 'sent-back', comment }, now);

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

export type FinishedDemoTask = Pick<Row, 'id' | 'title'> & {
  publishedBy: string;
  holderId: string;
};

/** A past approval, including its work, history and award. Every reset restores the same links and cursor IDs. */
export function writeFinishedDemoTask(
  tx: Transaction,
  finished: FinishedDemoTask,
  now: Date,
): void {
  const { id, publishedBy, holderId } = finished;
  const started = new Date(now.getTime() - 6 * 86_400_000);
  const approved = new Date(now.getTime() - 3 * 86_400_000);
  const submission = `${id}-submission`;
  tx.insert(tasks)
    .values({
      ...finished,
      why: 'Help visitors find their first task.',
      done: 'The guide is ready to share.',
      state: 'done',
      createdAt: started,
      publishedAt: started,
      heldAt: started,
      updatedAt: approved,
    })
    .run();
  tx.insert(submissions)
    .values({
      id: submission,
      taskId: id,
      memberId: holderId,
      note: 'The guide is ready to share.',
      links: ['https://example.test/guide'],
      createdAt: started,
    })
    .run();
  tx.insert(taskEvents)
    .values([
      { id: id + '-claimed', taskId: id, memberId: holderId, kind: 'claimed', createdAt: started },
      {
        id: id + '-submitted',
        taskId: id,
        memberId: holderId,
        kind: 'submitted',
        detail: submission,
        createdAt: started,
      },
      {
        id: id + '-approved',
        taskId: id,
        memberId: publishedBy,
        kind: 'approved',
        detail: submission,
        createdAt: approved,
      },
    ])
    .run();
  tx.insert(xpLedger)
    .values({
      id: id + '-award',
      taskId: id,
      memberId: holderId,
      kind: 'task-approved',
      amount: 25,
      createdAt: approved,
    })
    .run();
}

function eventLinks(tx: Transaction) {
  return tx
    .select({ taskId: eventTasks.taskId, event: { id: events.id, title: events.title } })
    .from(eventTasks)
    .innerJoin(events, eq(events.id, eventTasks.eventId));
}
