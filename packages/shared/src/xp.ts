import { commentSchema } from './comments';
import { idInChapterSchema } from './teams';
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
export const onboardingXp = 30;
export const eventCrewXp = 15;
/** How soon after a submission a review counts as fast, in hours. */
export const fastReviewHours = 48;

/** Whether a review answered a submission soon enough to earn `fastReviewXp`. */
export const isFastReview = (submittedAt: Date, reviewedAt: Date): boolean =>
  reviewedAt.getTime() - submittedAt.getTime() <= fastReviewHours * 60 * 60 * 1000;

/**
 * Why XP was awarded: a task of the member's was approved (its size's XP, to whoever did the
 * work), or they reviewed work within `fastReviewHours` of its submission (`fastReviewXp`); a
 * task earns each kind for a member once. They finished onboarding, or crewed an event that was
 * wrapped up. `focus` is focus time, by the day's rule (`xp-history.ts`), and `correction` is a
 * lead's, with its reason (story 8.1).
 */
export const xpKinds = [
  'task-approved',
  'fast-review',
  'onboarding',
  'event-crew',
  'focus',
  'correction',
] as const;
export type XpKind = (typeof xpKinds)[number];

/**
 * The kinds of XP that Rank counts (story 8.2), by name, so that a kind is private until it is
 * named here: focus time is the member's alone (`docs/SECURITY_PRIVACY.md`, section 4), and so is
 * any kind added later until somebody decides otherwise. A correction counts, as it corrects an
 * award; what that tells others is question Q113.
 */
export const rankedXpKinds = [
  'task-approved',
  'fast-review',
  'onboarding',
  'event-crew',
  'correction',
] as const satisfies readonly XpKind[];

const subject = z.object({ id: z.string(), title: z.string() });
const entry = z.object({ id: z.string(), by: shownMemberSchema, at: z.iso.datetime() });

export const cheerSchema = z.object({ on: z.boolean() });
export const feedCommentSchema = commentSchema.extend({ id: z.uuid() });
export const feedCommentsSchema = z.array(
  z.object({ id: z.string(), body: z.string(), by: z.string() }),
);
export const cheersSchema = z.object({
  cheers: z.number().int().nonnegative(),
  cheered: z.boolean(),
});
const feedback = cheersSchema.extend({ comments: z.number().int().nonnegative() }).optional();

/** A chapter's public activity, with its actor, time and the subject its link opens. */
export const feedItemSchema = z.discriminatedUnion('kind', [
  entry.extend({ feedback, kind: z.literal('task'), task: subject, xp: z.number().int() }),
  entry.extend({
    feedback,
    kind: z.enum(['session', 'event', 'member', 'onboarding', 'wrap-up']),
    subject,
  }),
]);
export type FeedItem = z.infer<typeof feedItemSchema>;

/** The chapter-visible detail of a published event or shared session. */
export const publicationSchema = entry.extend({
  viewerId: idInChapterSchema,
  scheduled: z.literal(true).optional(),
  /** For a session a member shared (story 7.2): how long they worked, in whole minutes. Its body is what it was on. */
  minutes: z.int().min(0).optional(),
  kind: z.enum(['session', 'event']),
  title: z.string(),
  body: z.string(),
});
export type Publication = z.infer<typeof publicationSchema>;

/** The last row's timestamp and stable ID form an exclusive paging boundary. */
export const feedCursorSchema = z
  .string()
  .max(200)
  .regex(/^\d{1,15}\|[a-zA-Z0-9.-]+$/);
/**
 * One award of the reader's own, with what earned it: XP is never shown without its reason
 * (`docs/GAMIFICATION.md`), so the reader is told each entry of their ledger by its kind and task.
 */
const award = z.object({ id: z.string(), xp: z.number().int(), at: z.iso.datetime() });
export const awardSchema = z.discriminatedUnion('kind', [
  award.extend({ kind: z.enum(['task-approved', 'fast-review']), task: subject }),
  award.extend({ kind: z.enum(['onboarding', 'focus']) }),
  award.extend({ kind: z.literal('event-crew'), event: subject }),
  // A lead's correction (story 8.1): who made it, by name, and the reason they gave.
  award.extend({ kind: z.literal('correction'), by: z.string(), reason: z.string() }),
]);
export type Award = z.infer<typeof awardSchema>;

/** Each page carries the chapter’s visible activity and its next cursor. */
export const feedPageSchema = z.object({
  items: z.array(feedItemSchema),
  next: feedCursorSchema.nullable(),
});
export type FeedPage = z.infer<typeof feedPageSchema>;
/** The first page also carries the reader’s XP and the awards that earned it. */
export const feedSchema = feedPageSchema.extend({
  xp: z.number().int(),
  mine: z.array(awardSchema),
});
export type Feed = z.infer<typeof feedSchema>;
