import { oneLine } from './teams';
import { z } from './zod';

/** The three chapter records that accept attached file links (story 11.6; R5). */
export const fileLinkTargetKinds = ['task', 'playbook', 'event'] as const;
export type FileLinkTargetKind = (typeof fileLinkTargetKinds)[number];

/** Recognised link kinds for icons and default titles; never fetched or authenticated. */
export const fileLinkKinds = [
  'google_doc',
  'google_sheet',
  'google_slides',
  'google_drive',
  'link',
] as const;
export type FileLinkKind = (typeof fileLinkKinds)[number];

/** Maximum lengths for an attached link's URL and editable title. */
export const fileLinkLimits = { url: 2048, title: 120 } as const;

// Reject ASCII C0/DEL and C1 control characters in URLs and titles.
// eslint-disable-next-line no-control-regex
const anyControlChar = /[\u0000-\u001f\u007f-\u009f]/;
// eslint-disable-next-line no-control-regex
const unsafeTitleControlChar = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/;

const googleDocPath = /^(?:\/a\/[^/]+)?\/document(?:\/|$)/;
const googleSheetPath = /^(?:\/a\/[^/]+)?\/spreadsheets(?:\/|$)/;
const googleSlidesPath = /^(?:\/a\/[^/]+)?\/presentation(?:\/|$)/;

/** Strictly http:// or https:// web address with a domain hostname, no control chars, max 2048 chars. */
export const fileLinkUrlSchema = z
  .string()
  .trim()
  .refine((value) => value.length > 0 && value.length <= fileLinkLimits.url)
  .refine((value) => !anyControlChar.test(value) && !/\s/.test(value))
  .pipe(z.url({ protocol: /^https?$/, hostname: z.regexes.domain }).max(fileLinkLimits.url));

/** Editable one-line link title: required non-empty trimmed text up to 120 chars. */
export const fileLinkTitleSchema = z
  .string()
  .refine((value) => !unsafeTitleControlChar.test(value))
  .pipe(oneLine(fileLinkLimits.title));

/** Whether a URL is a valid http: or https: web address safe to render as an anchor href. */
export function isSafeFileLink(url: string): boolean {
  return fileLinkUrlSchema.safeParse(url).success;
}

/**
 * Classifies a safe http(s) URL by exact hostname and pathname (never substring matching, so
 * spoofed URLs like `evil.com/docs.google.com` remain generic links).
 */
export function classifyFileLink(url: string): FileLinkKind {
  if (!isSafeFileLink(url)) return 'link';
  const parsed = new URL(url.trim());
  const hostname = parsed.hostname.toLowerCase();
  const pathname = parsed.pathname.toLowerCase();
  if (hostname === 'docs.google.com') {
    if (googleDocPath.test(pathname)) return 'google_doc';
    if (googleSheetPath.test(pathname)) return 'google_sheet';
    if (googleSlidesPath.test(pathname)) return 'google_slides';
    return 'link';
  }
  if (hostname === 'drive.google.com') return 'google_drive';
  return 'link';
}

const defaultGoogleTitles: Record<Exclude<FileLinkKind, 'link'>, string> = {
  google_doc: 'Google Doc',
  google_sheet: 'Google Sheet',
  google_slides: 'Google Slides',
  google_drive: 'Google Drive',
};

/** Sensible editable default title inferred purely from a URL string without any network fetch. */
export function defaultFileLinkTitle(url: string): string {
  if (!isSafeFileLink(url)) return '';
  const kind = classifyFileLink(url);
  if (kind !== 'link') return defaultGoogleTitles[kind];
  const host = new URL(url.trim()).hostname.toLowerCase().replace(/^www\./, '');
  return host.slice(0, fileLinkLimits.title);
}

/** What a member sends to attach a link to a task, playbook or event; clientId ensures idempotency. */
export const newFileLinkSchema = z.strictObject({
  clientId: z.uuid(),
  url: fileLinkUrlSchema,
  title: fileLinkTitleSchema,
});
export type NewFileLink = z.infer<typeof newFileLinkSchema>;

/** What a member sends to rename an attached link's title in place. */
export const updateFileLinkSchema = z.strictObject({
  title: fileLinkTitleSchema,
});
export type UpdateFileLink = z.infer<typeof updateFileLinkSchema>;

/** One attached file link as returned to a chapter member. */
export const fileLinkSchema = z.object({
  id: z.string().min(1),
  targetKind: z.enum(fileLinkTargetKinds),
  targetId: z.string().min(1),
  url: fileLinkUrlSchema,
  title: z.string().min(1),
  kind: z.enum(fileLinkKinds),
  addedBy: z.object({ id: z.string().min(1), name: z.string() }).nullable(),
  canEdit: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type FileLink = z.infer<typeof fileLinkSchema>;

/** List of links attached to one task, playbook or event, bound to the verified chapter member. */
export const fileLinksSchema = z.object({
  memberId: z.string().min(1),
  links: z.array(fileLinkSchema),
});
export type FileLinks = z.infer<typeof fileLinksSchema>;

/** Why an attach request was refused (409): the same clientId was already used for another link. */
export const fileLinkRefusedSchema = z.object({
  refused: z.enum(['changed']),
});
export type FileLinkRefusal = z.infer<typeof fileLinkRefusedSchema>['refused'];
