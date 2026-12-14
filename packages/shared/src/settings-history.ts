import { roles } from './permissions';
import { settingsSchema } from './settings';
import { slackAuditActions, slackUpdateKinds } from './slack';
import { z } from './zod';

const value = z.union([z.string(), z.number(), z.null()]);

/**
 * One change of one setting, as the history lists it: who made it, by the name they have in the
 * chapter now, when, and what the setting was before and after.
 */
export const settingChangedSchema = z.object({
  id: z.string(),
  by: z.string(),
  at: z.iso.datetime(),
  setting: z.keyof(settingsSchema),
  from: value,
  to: value,
});
export type SettingChanged = z.infer<typeof settingChangedSchema>;

/**
 * A comment a lead deleted that was not their own (story 3.6, answer A40), as the history lists
 * it: who deleted it, whose it was, by the name they have in the chapter now, and on which task,
 * as it is titled now. The words themselves are gone with the comment.
 */
export const commentDeletedSchema = z.object({
  id: z.string(),
  by: z.string(),
  at: z.iso.datetime(),
  kind: z.literal('comment-deleted'),
  author: z.string(),
  task: z.object({ id: z.string(), title: z.string() }),
});
export type CommentDeleted = z.infer<typeof commentDeletedSchema>;

/**
 * A lead's correction of a member's XP (story 8.1), as the history lists it for the chapter's
 * leads: who made it, whose XP it was, by the names they have now, how much was added, or taken
 * away where it is under nought, and the reason the lead gave.
 */
export const xpCorrectedSchema = z.object({
  id: z.string(),
  by: z.string(),
  at: z.iso.datetime(),
  kind: z.literal('xp-corrected'),
  member: z.string(),
  xp: z.int(),
  reason: z.string(),
});

/**
 * A lead's batch import of member invitations or past events (story 11.5; N4), logged by count
 * alone without emails or personal details.
 */
export const dataImportedSchema = z.object({
  id: z.string(),
  by: z.string(),
  at: z.iso.datetime(),
  kind: z.enum(['members-imported', 'events-imported']),
  count: z.int().nonnegative(),
});
export type DataImported = z.infer<typeof dataImportedSchema>;

/**
 * A lead's change to the chapter's Slack updates settings (story 11.4): records only the action
 * and enabled update kinds — never the secret webhook URL.
 */
export const slackChangedSchema = z.object({
  id: z.string(),
  by: z.string(),
  at: z.iso.datetime(),
  kind: z.literal('slack-changed'),
  action: z.enum(slackAuditActions),
  updates: z.array(z.enum(slackUpdateKinds)),
});
export type SlackChanged = z.infer<typeof slackChangedSchema>;

/**
 * A member deleted their own account (story 12.4): logged under "Former member" with zero email or name PII.
 */
export const accountDeletedSchema = z.object({
  id: z.string(),
  by: z.string(),
  at: z.iso.datetime(),
  kind: z.literal('account-deleted'),
});
export type AccountDeleted = z.infer<typeof accountDeletedSchema>;

/**
 * A lead's send of chapter release notes by email (story 12.3): records only the release version
 * and recipient count — never member email addresses.
 */
export const releaseNotesSentSchema = z.object({
  id: z.string(),
  by: z.string(),
  at: z.iso.datetime(),
  kind: z.literal('release-notes-sent'),
  version: z.string(),
  recipientCount: z.int().nonnegative(),
});
export type ReleaseNotesSent = z.infer<typeof releaseNotesSentSchema>;

/** A lead changed a member's chapter role (story 12.8; answer A30). */
export const roleChangedSchema = z.object({
  id: z.string(),
  by: z.string(),
  at: z.iso.datetime(),
  kind: z.literal('role-changed'),
  member: z.string(),
  from: z.enum(roles),
  to: z.enum(roles),
});
export type RoleChanged = z.infer<typeof roleChangedSchema>;

/** A lead paused, resumed, or removed a chapter member (story 12.8; answer A30). */
export const membershipChangedSchema = z.object({
  id: z.string(),
  by: z.string(),
  at: z.iso.datetime(),
  kind: z.enum(['membership-paused', 'membership-resumed', 'member-removed']),
  member: z.string(),
});
export type MembershipChanged = z.infer<typeof membershipChangedSchema>;

/**
 * A lead sent or cancelled one or more chapter invitations (story 12.8; answer A30).
 * Records role and count only — never the invited email address.
 */
export const invitationAuditedSchema = z.object({
  id: z.string(),
  by: z.string(),
  at: z.iso.datetime(),
  kind: z.enum(['invitation-sent', 'invitation-cancelled']),
  role: z.enum(roles),
  count: z.int().positive(),
});
export type InvitationAudited = z.infer<typeof invitationAuditedSchema>;

/** One entry of the chapter's history: settings, role/membership changes, invitations, XP corrections, moderation, imports, Slack, account deletion, or release notes sent. */
export const historyEntrySchema = z.union([
  settingChangedSchema,
  commentDeletedSchema,
  xpCorrectedSchema,
  dataImportedSchema,
  slackChangedSchema,
  accountDeletedSchema,
  releaseNotesSentSchema,
  roleChangedSchema,
  membershipChangedSchema,
  invitationAuditedSchema,
]);
export type HistoryEntry = z.infer<typeof historyEntrySchema>;

/** Why a change of settings was not made: it would leave the XP of the three sizes out of order. */
export const settingsRefusedSchema = z.object({ refused: z.enum(['xpOrder', 'currencyChanged']) });
export type SettingsRefused = z.infer<typeof settingsRefusedSchema>;

/** How many changes the history answers at most: the newest. */
export const historyShown = 100;

/**
 * A chapter's settings with their history, newest first, for a lead. `older` says that changes
 * older than those listed are kept. `timeZoneSaved` says whether a lead has saved a time zone:
 * until one has, the chapter is on the zone it starts with, and the settings page offers the
 * lead's own.
 */
export const chapterSettingsSchema = z.object({
  settings: settingsSchema,
  timeZoneSaved: z.boolean(),
  history: z.array(historyEntrySchema),
  older: z.boolean(),
});
export type ChapterSettings = z.infer<typeof chapterSettingsSchema>;

/**
 * What a change answers: the settings with their history as they are then, and which settings
 * this change changed. None is the answer to a change that asked for what was so already, as a
 * page that is behind asks for what another lead has set meanwhile.
 */
export const settingsChangedSchema = chapterSettingsSchema.extend({
  changed: z.array(z.keyof(settingsSchema)),
});
export type SettingsChanged = z.infer<typeof settingsChangedSchema>;
