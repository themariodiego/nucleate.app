import { z } from './zod';

/** The three kinds of app feedback a member can send (story 10.1; R22). */
export const feedbackKinds = ['problem', 'idea', 'praise'] as const;
export type FeedbackKind = (typeof feedbackKinds)[number];

/** The four statuses a feedback item moves through (stories 10.1 and 10.2; R22). */
export const feedbackStatuses = ['new', 'planned', 'done', 'not_now'] as const;
export type FeedbackStatus = (typeof feedbackStatuses)[number];

/** Maximum lengths for app feedback fields. */
export const feedbackLimits = {
  body: 2000,
  page: 200,
  appVersion: 40,
  reply: 2000,
} as const;

const controlChars = /\p{Cc}/u;

/** An in-app path attached to feedback: begins with a single `/` and holds no spaces or control characters. */
export const feedbackPageSchema = z
  .string()
  .trim()
  .min(1)
  .max(feedbackLimits.page)
  .refine(
    (value) =>
      value.startsWith('/') &&
      !value.startsWith('//') &&
      !controlChars.test(value) &&
      !/\s/.test(value),
    { message: 'Page must be an in-app path starting with /.' },
  );

/** Returns a safe in-app path for attaching to feedback, falling back when missing or invalid. */
export function normalizeFeedbackPage(raw: string | undefined, fallback: string): string {
  const parsed = feedbackPageSchema.safeParse(raw);
  return parsed.success ? parsed.data : fallback;
}

/** An app version attached to feedback: one non-empty line without control characters. */
export const appVersionSchema = z
  .string()
  .trim()
  .min(1)
  .max(feedbackLimits.appVersion)
  .refine((value) => !controlChars.test(value), {
    message: 'App version must be a single line without control characters.',
  });

/** What a member sends when submitting feedback: `clientId` makes retries idempotent per member. */
export const newFeedbackSchema = z.strictObject({
  clientId: z.uuid(),
  kind: z.enum(feedbackKinds),
  body: z.string().trim().min(1).max(feedbackLimits.body),
  page: feedbackPageSchema,
  appVersion: appVersionSchema,
  shareNameWithMaintainers: z.boolean().default(false),
});
export type NewFeedback = z.infer<typeof newFeedbackSchema>;

/** One feedback item as its sender reads it on Feedback (story 10.1; R22). */
export const ownFeedbackItemSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(feedbackKinds),
  body: z.string(),
  page: z.string(),
  appVersion: z.string(),
  status: z.enum(feedbackStatuses),
  reply: z.string().nullable(),
  repliedAt: z.iso.datetime().nullable(),
  shareNameWithMaintainers: z.boolean(),
  createdAt: z.iso.datetime(),
});
export type OwnFeedbackItem = z.infer<typeof ownFeedbackItemSchema>;

/** What `GET /api/c/:chapter/feedback` returns to the signed-in member: only their own items. */
export const ownFeedbackListSchema = z.object({
  memberId: z.string().min(1),
  timeZone: z.string().min(1),
  items: z.array(ownFeedbackItemSchema),
});
export type OwnFeedbackList = z.infer<typeof ownFeedbackListSchema>;

/** Why a feedback submission was refused (409): the same clientId was already used with other words. */
export const feedbackRefusedSchema = z.object({
  refused: z.enum(['changed']),
});
export type FeedbackRefusal = z.infer<typeof feedbackRefusedSchema>['refused'];

/** Draft kept in browser storage while a member writes feedback, surviving reloads. */
export const feedbackDraftSchema = z.object({
  submissionId: z.union([z.literal(''), z.uuid()]),
  kind: z.enum(feedbackKinds),
  body: z.string(),
  shareNameWithMaintainers: z.boolean(),
});
export type FeedbackDraft = z.infer<typeof feedbackDraftSchema>;

/** One feedback item as a chapter lead sees it in the lead inbox (story 10.2; R22). */
export const leadFeedbackItemSchema = ownFeedbackItemSchema.extend({
  senderName: z.string().nullable(),
  repliedByName: z.string().nullable(),
  passedToMaintainersAt: z.iso.datetime().nullable(),
});
export type LeadFeedbackItem = z.infer<typeof leadFeedbackItemSchema>;

/** What `GET /api/c/:chapter/feedback/inbox` returns to an active chapter lead, newest first. */
export const leadFeedbackListSchema = z.object({
  memberId: z.string().min(1),
  timeZone: z.string().min(1),
  items: z.array(leadFeedbackItemSchema),
});
export type LeadFeedbackList = z.infer<typeof leadFeedbackListSchema>;

/** What a lead sends when marking a feedback item's status and reply (story 10.2; R22). */
export const handleFeedbackSchema = z.strictObject({
  status: z.enum(feedbackStatuses),
  reply: z
    .string()
    .trim()
    .max(feedbackLimits.reply)
    .transform((value) => (value.length > 0 ? value : null))
    .nullable(),
});
export type HandleFeedback = z.infer<typeof handleFeedbackSchema>;

/** What a lead sends when passing a feedback item to maintainers: an empty object with no extra keys. */
export const passFeedbackSchema = z.strictObject({});
