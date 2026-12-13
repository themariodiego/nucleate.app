import { z } from './zod';

export const mailKinds = ['mention', 'review', 'digest'] as const;
export const mailKindSchema = z.enum(mailKinds);
export type MailKind = (typeof mailKinds)[number];
export const mailPreferenceSchema = z.object({ kind: mailKindSchema, enabled: z.boolean() });
export const mailPreferencesSchema = z.object({
  mention: z.boolean(),
  review: z.boolean(),
  digest: z.boolean(),
});
export type MailPreferences = z.infer<typeof mailPreferencesSchema>;
export const messageSchema = z.object({
  kind: mailKindSchema,
  summary: z.string(),
  sections: z.array(z.object({ heading: z.string(), lines: z.array(z.string()) })),
});
export type MailMessage = z.infer<typeof messageSchema>;
export const notificationEmailSchema = messageSchema.extend({
  link: z.string().regex(/^\/[a-z0-9-]+\/(board|task\/[\w-]+)$/),
  stop: z.string().regex(/^\/(?:settings\/)?unsubscribe#[0-9a-f]{64}$/),
  sentAt: z.iso.datetime(),
  to: z.string(),
  id: z.string(),
});
export const maintainerFeedbackEmailSchema = z.object({
  kind: z.literal('maintainer-feedback'),
  summary: z.string(),
  sections: z.array(z.object({ heading: z.string(), lines: z.array(z.string()) })),
  link: z.string().regex(/^\/[a-z0-9-]+\/feedback$/),
  sentAt: z.iso.datetime(),
  to: z.string(),
  id: z.string(),
});
export const releaseNotesEmailSchema = z.object({
  kind: z.literal('release-notes'),
  version: z.string(),
  subject: z.string(),
  summary: z.string(),
  sections: z.array(z.object({ heading: z.string(), lines: z.array(z.string()) })),
  link: z.string().regex(/^\/[a-z0-9-]+\/whats-new$/),
  sentAt: z.iso.datetime(),
  to: z.string(),
  id: z.string(),
});
