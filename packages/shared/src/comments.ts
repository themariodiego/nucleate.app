import { shownMemberSchema, taskEventKinds, taskLimits } from './tasks';
import { z } from './zod';

/**
 * A mention, as a comment keeps it (story 3.6): `@[` and the member's id in the chapter and `]`.
 * The id is what is stored, so a mention follows a member's name wherever it changes, and a page
 * shows it as the name. An id has no space and no bracket, so a `[` in plain words is never one.
 */
const mentionToken = /@\[([^\s[\]@]{1,64})\]/g;

/** The members a comment mentions, by their id in the chapter, each once, in the order written. */
export const mentionsIn = (body: string): string[] => [
  ...new Set([...body.matchAll(mentionToken)].map(([, id = '']) => id)),
];

/**
 * A comment's body in pieces, as a page draws it: words as they were written, and each mention by
 * the member's id, for the page to show as their name. Nothing is read as markup.
 */
export function piecesOf(body: string): ({ words: string } | { mention: string })[] {
  const pieces: ({ words: string } | { mention: string })[] = [];
  let from = 0;
  for (const match of body.matchAll(mentionToken)) {
    if (match.index > from) pieces.push({ words: body.slice(from, match.index) });
    pieces.push({ mention: match[1] ?? '' });
    from = match.index + match[0].length;
  }
  if (from < body.length) pieces.push({ words: body.slice(from) });
  return pieces;
}

/**
 * A comment as it is written in the browser, which keeps a draft of it for its writer until it is
 * sent: the words with each mention as `@` and the name the writer chose, and the members chosen
 * for those names, by id. What is sent is the body with each chosen name as the member's id.
 */
export const commentDraftSchema = z.object({
  text: z.string(),
  submissionId: z.uuid().optional(),
  mentions: z.array(z.object({ id: z.string(), name: z.string() })),
});
export type CommentDraft = z.infer<typeof commentDraftSchema>;

/**
 * Why a body is no comment, for a page to say so truthfully: nothing in it, or more letters than
 * a comment takes once each mention is written as the member's id, which is longer than a name;
 * nothing where it is a comment. The one rule is `commentSchema`; this names which half refused.
 */
export function whyNotAComment(body: string): 'empty' | 'tooLong' | undefined {
  const letters = body.trim().length;
  return letters === 0 ? 'empty' : letters > taskLimits.text ? 'tooLong' : undefined;
}

/** What writing a comment sends, new or changed: plain words, a few lines at most, with its mentions as `mentionToken` keeps them. Strict so browser clients can never set server-only fields such as `viaClaude`. */
export const commentSchema = z.strictObject({
  body: z.string().trim().min(1).max(taskLimits.text),
});
export type Comment = z.infer<typeof commentSchema>;

const entry = {
  id: z.string(),
  by: shownMemberSchema,
  at: z.iso.datetime(),
  /** True when the action was performed through the member's Claude connector. */
  viaClaude: z.boolean().optional(),
};

/**
 * A comment as a task's activity tells it: who wrote it, when, what it says, the members it
 * mentions by id and by the name they have in the chapter, and when it was last edited, which is
 * the one mark an edit leaves (no history is kept). Who may edit or delete it is the one
 * permissions function, `can(actor, 'edit-comments', { author: by.id })`.
 */
export const commentEntrySchema = z.object({
  ...entry,
  kind: z.literal('comment'),
  body: z.string(),
  mentions: z.array(z.object({ id: z.string(), name: z.string() })),
  editedAt: z.iso.datetime().nullable(),
});
export type CommentEntry = z.infer<typeof commentEntrySchema>;

/**
 * One thing that happened to a task, as its activity tells it (stories 3.3 to 3.5): who, what and
 * when, and the detail its kind needs in words: the name of whom it was assigned to, the reason it
 * was given back with, the comment it was sent back with, and nothing for the rest.
 */
export const eventEntrySchema = z.object({
  ...entry,
  kind: z.enum(taskEventKinds),
  detail: z.string(),
});
export type EventEntry = z.infer<typeof eventEntrySchema>;

/**
 * A task's activity (story 3.6): everything that happened to it on the board and every comment on
 * it, in the order they happened, the oldest first. Told to every member who may read the task.
 */
export const activitySchema = z.object({
  activity: z.array(z.union([commentEntrySchema, eventEntrySchema])),
});
export type Activity = z.infer<typeof activitySchema>;
export type ActivityEntry = Activity['activity'][number];
