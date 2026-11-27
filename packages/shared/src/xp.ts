import { shownMemberSchema } from './tasks';
import { z } from './zod';

/**
 * The XP rules that are built (story 3.5; `docs/GAMIFICATION.md`). XP is an append-only ledger: an
 * entry for each award, never a running total, and a member's total is the sum of their entries.
 * What approved work earns is the task's size's XP from the chapter's settings; the one rule that
 * is a number of its own is the fast review.
 */

/** What a reviewer earns for a review done within `fastReviewHours` of the submission it answers. */
export const fastReviewXp = 5;
/** How soon after a submission a review counts as fast, in hours. */
export const fastReviewHours = 48;

/** Whether a review answered a submission soon enough to earn `fastReviewXp`. */
export const isFastReview = (submittedAt: Date, reviewedAt: Date): boolean =>
  reviewedAt.getTime() - submittedAt.getTime() <= fastReviewHours * 60 * 60 * 1000;

/**
 * Why XP was awarded: a task of the member's was approved (its size's XP, to whoever did the
 * work), or they reviewed work within `fastReviewHours` of its submission (`fastReviewXp`). A
 * task earns each kind for a member once.
 */
export const xpKinds = ['task-approved', 'fast-review'] as const;
export type XpKind = (typeof xpKinds)[number];

/**
 * One piece of finished work in the feed (story 3.5, answer A4): who finished which task, for how
 * much XP, and when it was approved. Epic 4's feed takes this place.
 */
export const feedItemSchema = z.object({
  id: z.string(),
  by: shownMemberSchema,
  task: z.object({ id: z.string(), title: z.string() }),
  xp: z.number().int(),
  at: z.iso.datetime(),
});
export type FeedItem = z.infer<typeof feedItemSchema>;

/**
 * One award of the reader's own, with what earned it: XP is never shown without its reason
 * (`docs/GAMIFICATION.md`), so the reader is told each entry of their ledger by its kind and task.
 */
export const awardSchema = z.object({
  id: z.string(),
  kind: z.enum(xpKinds),
  task: z.object({ id: z.string(), title: z.string() }),
  xp: z.number().int(),
  at: z.iso.datetime(),
});
export type Award = z.infer<typeof awardSchema>;

/**
 * What Home shows of the chapter's finished work and the reader's XP: the reader's XP so far, the
 * sum of their ledger; their own awards, newest first, each with what earned it (`mine`); and the
 * chapter's approvals, newest first; each list at most the newest hundred.
 */
export const feedSchema = z.object({
  xp: z.number().int(),
  mine: z.array(awardSchema),
  items: z.array(feedItemSchema),
});
export type Feed = z.infer<typeof feedSchema>;
