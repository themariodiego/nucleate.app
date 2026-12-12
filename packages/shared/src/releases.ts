import { z } from './zod';

/** Schema for a release version identifier (e.g. `1.3.0`). */
export const releaseVersionSchema = z
  .string()
  .trim()
  .regex(/^[0-9]+\.[0-9]+\.[0-9]+$/);

/** Schema for a single release note entry in plain English. */
export const releaseNoteSchema = z.object({
  version: releaseVersionSchema,
  publishedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  title: z.string().min(1),
  summary: z.string().min(1),
  changes: z.array(z.string().min(1)).min(1),
});
export type ReleaseNote = z.infer<typeof releaseNoteSchema>;

/**
 * Curated list of nucleate.app releases, ordered newest first, in plain words for chapter members.
 * No internal identifiers, jargon, or ticket numbers appear here.
 */
export const releases: readonly ReleaseNote[] = [
  {
    version: '1.3.0',
    publishedAt: '2026-12-12',
    title: 'Updates without losing your place',
    summary:
      'You can see what changed in each version and refresh safely whenever an update is ready.',
    changes: [
      'When a new version is ready, a notice asks you to refresh and keeps anything you are writing.',
      'What’s new lists each release in plain words.',
      'Members who opt in can get release notes by email after a lead reads a preview and sends them.',
    ],
  },
  {
    version: '1.2.0',
    publishedAt: '2026-12-01',
    title: 'Install on your phone or computer',
    summary: 'Keep nucleate.app one tap away and open right where you left off.',
    changes: [
      'Install nucleate.app from your browser on Windows, Mac, Android, or iPhone.',
      'Opening the installed app returns you to the chapter screen you used last.',
      'Attach links to shared documents directly on tasks, playbooks, and events.',
    ],
  },
  {
    version: '1.1.0',
    publishedAt: '2026-11-18',
    title: 'Partners, feedback, and chapter health',
    summary: 'Track partner outreach, share app feedback, and see how your chapter is doing.',
    changes: [
      'Keep a chapter list of partner contacts, promises, and follow-up reminders.',
      'Send problems, ideas, or praise from any screen and read replies from your leads.',
      'Leads can view a simple monthly picture of chapter activity and event attendance.',
    ],
  },
];

/** Finds a release entry by its exact version string. */
export function findRelease(version: string): ReleaseNote | undefined {
  return releases.find((item) => item.version === version);
}

/** Formats the plain-English release notes email subject, sections, and body for preview and delivery. */
export function formatReleaseEmail(release: ReleaseNote, chapterName: string) {
  const subject = `What’s new in nucleate.app (${release.version}): ${release.title}`;
  const summary = `${chapterName} release notes for version ${release.version}. ${release.summary}`;
  const sections = [{ heading: release.title, lines: [...release.changes] }];
  const bodyText = [
    release.title,
    '',
    release.summary,
    '',
    ...release.changes.map((line) => `• ${line}`),
  ].join('\n');
  return { subject, summary, sections, bodyText };
}

/** Record of a release notes email sent to opted-in members in a chapter. */
export const releaseSendRecordSchema = z.object({
  version: releaseVersionSchema,
  sentAt: z.iso.datetime(),
  sentByName: z.string(),
  recipientCount: z.number().int().min(0),
});
export type ReleaseSendRecord = z.infer<typeof releaseSendRecordSchema>;

/** Release entry together with chapter-local send status (shown to leads only). */
export const releaseNoteItemSchema = releaseNoteSchema.extend({
  sent: releaseSendRecordSchema.nullable(),
});
export type ReleaseNoteItem = z.infer<typeof releaseNoteItemSchema>;

/** Response for `GET /api/c/:chapter/releases`. */
export const releasesListSchema = z.object({
  releases: z.array(releaseNoteItemSchema),
  optedIn: z.boolean(),
  canSend: z.boolean(),
});
export type ReleasesList = z.infer<typeof releasesListSchema>;

/** Response for `GET` / `PUT /api/c/:chapter/releases/preference`. */
export const releasePreferenceSchema = z.object({
  optedIn: z.boolean(),
});
export type ReleasePreference = z.infer<typeof releasePreferenceSchema>;

/** Request body for `PUT /api/c/:chapter/releases/preference`. */
export const releasePreferenceChangeSchema = z.strictObject({
  optedIn: z.boolean(),
});
export type ReleasePreferenceChange = z.infer<typeof releasePreferenceChangeSchema>;

/**
 * Response for `GET /api/c/:chapter/releases/:version/preview` (lead-only).
 * Intentionally exposes only `recipientCount`, never individual member email addresses.
 */
export const releaseEmailPreviewSchema = z.object({
  version: releaseVersionSchema,
  subject: z.string(),
  summary: z.string(),
  sections: z.array(z.object({ heading: z.string(), lines: z.array(z.string()) })),
  bodyText: z.string(),
  recipientCount: z.number().int().min(0),
  alreadySent: releaseSendRecordSchema.nullable(),
});
export type ReleaseEmailPreview = z.infer<typeof releaseEmailPreviewSchema>;

/** Request body for `POST /api/c/:chapter/releases/:version/send`. Requires explicit preview confirmation. */
export const sendReleaseEmailSchema = z.strictObject({
  previewed: z.literal(true),
});
export type SendReleaseEmail = z.infer<typeof sendReleaseEmailSchema>;

/** Response for `POST /api/c/:chapter/releases/:version/send`. */
export const sendReleaseEmailResultSchema = z.object({
  sent: releaseSendRecordSchema,
  deliveredCount: z.number().int().min(0),
});
export type SendReleaseEmailResult = z.infer<typeof sendReleaseEmailResultSchema>;

/** 409 conflict refusal reasons when sending release notes. */
export const releaseRefusalSchema = z.object({
  refused: z.enum(['alreadySent', 'noRecipients']),
});
export type ReleaseRefusal = z.infer<typeof releaseRefusalSchema>;
