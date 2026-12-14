import { idInChapterSchema } from './teams';
import { z } from './zod';

/**
 * The public chapter update types a lead may opt to post to Slack (story 11.4; N3).
 * Structural allowlist: 1:1s, season goals, partners, feedback and focus sessions are never included.
 */
export const slackUpdateKinds = [
  'taskPublished',
  'taskCompleted',
  'eventPublished',
  'playbookPublished',
] as const;
export type SlackUpdateKind = (typeof slackUpdateKinds)[number];

/** Recorded Slack post kinds: the four allowlisted public updates plus lead-triggered test posts. */
export const slackPostKinds = [...slackUpdateKinds, 'test'] as const;
export type SlackPostKind = (typeof slackPostKinds)[number];

/** Delivery states for rows in the chapter's Slack outbox/delivery log. */
export const slackPostStatuses = ['queued', 'delivered', 'failed'] as const;
export type SlackPostStatus = (typeof slackPostStatuses)[number];

/** Audit actions recorded when a chapter lead changes Slack settings (never storing the secret URL). */
export const slackAuditActions = ['connected', 'updated', 'disconnected'] as const;
export type SlackAuditAction = (typeof slackAuditActions)[number];

/** Default update toggles for a newly configured Slack webhook. */
export const defaultSlackUpdates: SlackUpdates = {
  taskPublished: true,
  taskCompleted: true,
  eventPublished: true,
  playbookPublished: true,
};

/** Maximum length accepted for a Slack incoming webhook URL. */
export const slackWebhookMaxLength = 256;

const slackServicePath = /^\/services\/([A-Za-z0-9]+)\/([A-Za-z0-9]+)\/([A-Za-z0-9]+)$/;
const slackWebhookMessage =
  'Enter a Slack webhook address starting with https://hooks.slack.com/services/.';

/**
 * Validates and normalises a Slack incoming webhook URL against SSRF rules:
 * HTTPS only, exact hostname `hooks.slack.com`, `/services/<seg1>/<seg2>/<seg3>` with three
 * non-empty ASCII alphanumeric segments, no credentials, no custom port, no query or hash.
 */
export function parseSlackWebhookUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > slackWebhookMaxLength) return null;
  // Reject raw ?, #, @ or whitespace inside the URL even if empty (WHATWG URL strips bare ? or #).
  if (/[?#\s@]/.test(trimmed)) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.hostname !== 'hooks.slack.com') return null;
  if (parsed.username !== '' || parsed.password !== '') return null;
  if (parsed.port !== '') return null;
  if (parsed.search !== '' || parsed.hash !== '') return null;
  if (!slackServicePath.test(parsed.pathname)) return null;
  // Reject explicit `:443` or upper-case/percent-encoded host tricks by matching canonical form.
  const canonical = `https://hooks.slack.com${parsed.pathname}`;
  if (trimmed.toLowerCase().startsWith('https://hooks.slack.com:')) return null;
  if (parsed.href !== canonical) return null;
  return canonical;
}

/** Zod schema validating a Slack incoming webhook URL strictly at the edge. */
export const slackWebhookUrlSchema = z.string().transform((value, ctx) => {
  const parsed = parseSlackWebhookUrl(value);
  if (!parsed) {
    ctx.addIssue({ code: 'custom', message: slackWebhookMessage });
    return z.NEVER;
  }
  return parsed;
});

/**
 * Masks a validated Slack webhook URL so only a safe non-secret hint is ever returned to the browser.
 * Example: `https://hooks.slack.com/services/T0…/B0…/…4567`.
 */
export function maskSlackWebhookUrl(url: string): string {
  const canonical = parseSlackWebhookUrl(url);
  if (!canonical) return 'https://hooks.slack.com/services/…';
  const match = slackServicePath.exec(new URL(canonical).pathname);
  if (!match) return 'https://hooks.slack.com/services/…';
  const [, team = '', bot = '', secret = ''] = match;
  const teamHint = team.length > 2 ? `${team.slice(0, 2)}…` : '…';
  const botHint = bot.length > 2 ? `${bot.slice(0, 2)}…` : '…';
  const secretHint = secret.length >= 8 ? `…${secret.slice(-4)}` : '••••';
  return `https://hooks.slack.com/services/${teamHint}/${botHint}/${secretHint}`;
}

/** Which public chapter updates a chapter posts to Slack. */
export const slackUpdatesSchema = z.strictObject({
  taskPublished: z.boolean(),
  taskCompleted: z.boolean(),
  eventPublished: z.boolean(),
  playbookPublished: z.boolean(),
});
export type SlackUpdates = z.infer<typeof slackUpdatesSchema>;

/** Request body for `PUT /api/c/:chapter/slack`. */
export const slackConfigChangeSchema = z
  .strictObject({
    webhookUrl: z.union([slackWebhookUrlSchema, z.null()]).optional(),
    updates: slackUpdatesSchema.optional(),
    expectedMember: idInChapterSchema.optional(),
  })
  .refine((data) => data.webhookUrl !== undefined || data.updates !== undefined, {
    message: 'Provide a webhook address or update choices.',
  });
export type SlackConfigChange = z.infer<typeof slackConfigChangeSchema>;

/** Request body for `POST /api/c/:chapter/slack/test`. */
export const slackTestRequestSchema = z.strictObject({
  expectedMember: idInChapterSchema.optional(),
});
export type SlackTestRequest = z.infer<typeof slackTestRequestSchema>;

/** One recorded Slack post in the chapter's outbox/delivery log (never holds the webhook URL). */
export const slackPostSchema = z.object({
  id: z.string(),
  kind: z.enum(slackPostKinds),
  text: z.string(),
  status: z.enum(slackPostStatuses),
  createdAt: z.iso.datetime(),
  deliveredAt: z.iso.datetime().nullable(),
});
export type SlackPost = z.infer<typeof slackPostSchema>;

/** Response of `GET` and `PUT /api/c/:chapter/slack`: never echoes the raw webhook URL. */
export const slackConfigResponseSchema = z.object({
  memberId: idInChapterSchema,
  hasWebhook: z.boolean(),
  webhookHint: z.string().nullable(),
  updates: slackUpdatesSchema,
  updatedAt: z.iso.datetime().nullable(),
  recentPosts: z.array(slackPostSchema),
});
export type SlackConfigResponse = z.infer<typeof slackConfigResponseSchema>;

/** Refusal codes for Slack actions. */
export const slackRefusedSchema = z.object({
  refused: z.enum(['noWebhook']),
});
export type SlackRefused = z.infer<typeof slackRefusedSchema>;

/** Response of `POST /api/c/:chapter/slack/test`. */
export const slackTestResponseSchema = z.object({
  memberId: idInChapterSchema,
  post: slackPostSchema,
  config: slackConfigResponseSchema,
});
export type SlackTestResponse = z.infer<typeof slackTestResponseSchema>;
