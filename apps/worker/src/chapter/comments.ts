import {
  can,
  mentionsIn,
  type Activity,
  type ActivityEntry,
  type CommentEntry,
  type ShownMember,
} from '@nucleate/shared';
import { and, eq, ne, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive, shownMembers } from './members';
import { tell } from './notifications';
import { auditLog, comments, members, taskEvents } from './schema';
import { onBoard } from './tasks';

type Member = typeof members.$inferSelect;
type Row = typeof comments.$inferSelect;
type Event = typeof taskEvents.$inferSelect;

/** What writing a comment answers: the comment as it is now, why it was not written, or nothing for a member who may not. */
export type CommentAnswer = CommentEntry | { refused: 'noTask' | 'noMember' } | undefined;

/** A member by id as the activity names them; one whose row is gone, which no store does, is named by id alone. */
type Named = (id: string) => ShownMember;

/** A comment as the activity tells it, its mentions by the name each member has now. */
const toldComment = (row: Row, named: Named): CommentEntry => ({
  kind: 'comment',
  id: row.id,
  by: named(row.memberId),
  at: row.createdAt.toISOString(),
  body: row.body,
  mentions: mentionsIn(row.body).map((id) => ({ id, name: named(id).name })),
  editedAt: row.editedAt?.toISOString() ?? null,
  ...(row.viaClaude && { viaClaude: true }),
});

/**
 * An event as the activity tells it: the detail its kind needs in words, which is the name of whom
 * a task was assigned to, the reason it was given back with and the comment it was sent back with.
 * A submission's id, which a hand-in and an approval keep, says nothing to a reader.
 */
const toldEvent = (event: Event, named: Named): ActivityEntry => ({
  kind: event.kind,
  id: event.id,
  by: named(event.memberId),
  at: event.createdAt.toISOString(),
  detail:
    event.kind === 'assigned'
      ? named(event.detail).name
      : event.kind === 'given-back' || event.kind === 'sent-back'
        ? event.detail
        : '',
  ...(event.viaClaude && { viaClaude: true }),
});

/** A task's rows of one table, in the order they were written. */
const inOrder = <T extends { createdAt: Date }>(
  tx: Transaction,
  table: typeof taskEvents | typeof comments,
  taskId: string,
) =>
  tx
    .select()
    .from(table)
    .where(eq(table.taskId, taskId))
    .orderBy(table.createdAt, sql`${table}.rowid`)
    .all() as T[];

/**
 * A task's activity (story 3.6): everything that happened to it on the board (`task_events`) and
 * every comment on it, in the order they happened, the oldest first, each with who did it as the
 * members see a member. Everybody the activity names is read in one go (`shownMembers`), so a
 * long discussion costs one query for its people. A task off the board is no task here, as to a
 * move: a draft is not every member's to discuss.
 */
export function activityFor(tx: Transaction, taskId: string): Activity | { refused: 'noTask' } {
  if (!onBoard(tx, taskId)) return { refused: 'noTask' };
  const events = inOrder<Event>(tx, taskEvents, taskId);
  const written = inOrder<Row>(tx, comments, taskId);
  const people = shownMembers(tx, [
    ...events.flatMap((event) => [
      event.memberId,
      ...(event.kind === 'assigned' ? [event.detail] : []),
    ]),
    ...written.flatMap((row) => [row.memberId, ...mentionsIn(row.body)]),
  ]);
  const named: Named = (id) => people.get(id) ?? { id, name: '', photo: null };
  const entries = [
    ...events.map((event) => toldEvent(event, named)),
    ...written.map((row) => toldComment(row, named)),
  ];
  // By when each happened; of two at one moment, the event before the comment (a stable sort).
  return { activity: entries.sort((one, other) => one.at.localeCompare(other.at)) };
}

/** Whether everybody a comment mentions is a member here who can open the chapter and has said their name. */
const allHere = (tx: Transaction, mentioned: string[]) =>
  mentioned.every((id) =>
    tx
      .select({ id: members.id })
      .from(members)
      .where(and(eq(members.id, id), isActive, ne(members.name, '')))
      .get(),
  );

/** Tells each member newly mentioned that they were, never the author of their own words. */
function tellMentioned(
  tx: Transaction,
  actor: Member,
  taskId: string,
  mentioned: string[],
  before: string[],
  now: Date,
) {
  for (const id of mentioned) {
    if (id !== actor.id && !before.includes(id)) tell(tx, id, 'mentioned', taskId, actor.id, now);
  }
}

/** The comment as it is now, after a write, with everybody it names. */
const answered = (tx: Transaction, row: Row): CommentEntry => {
  const people = shownMembers(tx, [row.memberId, ...mentionsIn(row.body)]);
  return toldComment(row, (id) => people.get(id) ?? { id, name: '', photo: null });
};

/**
 * Writes a comment on a task on the board, for any member of the chapter (story 3.6). Whoever it
 * mentions must be a member here who can open the chapter and has said their name, else
 * `noMember` and nothing is written; each of them but the author is told, in the same transaction.
 */
export function addComment(
  tx: Transaction,
  actor: Member,
  taskId: string,
  body: string,
  now: Date,
  viaClaude = false,
): CommentAnswer {
  if (!onBoard(tx, taskId)) return { refused: 'noTask' };
  const mentioned = mentionsIn(body);
  if (!allHere(tx, mentioned)) return { refused: 'noMember' };
  const row = {
    id: crypto.randomUUID(),
    taskId,
    memberId: actor.id,
    body,
    viaClaude,
    createdAt: now,
  };
  tx.insert(comments).values(row).run();
  tellMentioned(tx, actor, taskId, mentioned, [], now);
  return answered(tx, { ...row, editedAt: null });
}

/** A comment of a task on the board, by its id, or nothing: one of another task is no comment here. */
function commentOf(tx: Transaction, taskId: string, commentId: string) {
  if (!onBoard(tx, taskId)) return undefined;
  return tx
    .select()
    .from(comments)
    .where(and(eq(comments.id, commentId), eq(comments.taskId, taskId)))
    .get();
}

/**
 * Changes what a comment says, for its author alone, by the one permissions function
 * (`edit-comments`): nothing for anybody else, a lead included. The comment is marked as edited,
 * and no earlier wording is kept. Somebody mentioned for the first time by the change is told.
 */
export function changeComment(
  tx: Transaction,
  actor: Member,
  taskId: string,
  commentId: string,
  body: string,
  now: Date,
): CommentAnswer {
  const before = commentOf(tx, taskId, commentId);
  if (!before) return { refused: 'noTask' };
  if (!can(actor, 'edit-comments', { author: before.memberId })) return undefined;
  const mentioned = mentionsIn(body);
  if (!allHere(tx, mentioned)) return { refused: 'noMember' };
  const change = { body, editedAt: now };
  tx.update(comments).set(change).where(eq(comments.id, commentId)).run();
  tellMentioned(tx, actor, taskId, mentioned, mentionsIn(before.body), now);
  return answered(tx, { ...before, ...change });
}

/**
 * Deletes a comment, for its author, and for a lead (`delete-comments`, answer A40): the row goes,
 * and nothing of its words is kept. A lead's deletion of another member's comment is listed in
 * the chapter's history, in the same transaction, with the task and the author; one's own is not.
 */
export function deleteComment(
  tx: Transaction,
  actor: Member,
  taskId: string,
  commentId: string,
  now: Date,
): true | { refused: 'noTask' } | undefined {
  const before = commentOf(tx, taskId, commentId);
  if (!before) return { refused: 'noTask' };
  if (!can(actor, 'delete-comments', { author: before.memberId })) return undefined;
  tx.delete(comments).where(eq(comments.id, commentId)).run();
  if (before.memberId !== actor.id) {
    const detail = { taskId, authorId: before.memberId };
    const entry = { id: crypto.randomUUID(), memberId: actor.id, kind: 'comment-deleted' as const };
    tx.insert(auditLog)
      .values({ ...entry, detail, createdAt: now })
      .run();
  }
  return true;
}
