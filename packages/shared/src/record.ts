import { dayWithYear, timeZoneOrDevice } from './dates';
import { shownMemberSchema } from './tasks';
import { oneLine } from './teams';
import { z } from './zod';

/** The four parts of a member's contribution record (story 9.1), in display order. */
export const recordKinds = ['task', 'event', 'role', 'playbook'] as const;
export type RecordKind = (typeof recordKinds)[number];

/** Lengths of a record line and its stable entry key. */
export const recordLimits = { line: 240, key: 160 } as const;

const recordKeySchema = z.string().min(1).max(recordLimits.key);

/** One line of a member's own record, with its original text, optional rewrite and hidden flag. */
export const recordEntrySchema = z.object({
  key: recordKeySchema,
  kind: z.enum(recordKinds),
  original: z.string(),
  custom: z.string().nullable(),
  text: z.string(),
  hidden: z.boolean(),
  at: z.iso.datetime(),
});
export type RecordEntry = z.infer<typeof recordEntrySchema>;

/** One active lead of the chapter, and whether this member has shared their record with them. */
export const recordLeadSchema = shownMemberSchema.extend({
  shared: z.boolean(),
});
export type RecordLead = z.infer<typeof recordLeadSchema>;

/** One active member who has shared their record with the signed-in lead. */
export const sharedRecordLinkSchema = shownMemberSchema.extend({
  sharedAt: z.iso.datetime(),
});
export type SharedRecordLink = z.infer<typeof sharedRecordLinkSchema>;

/** A member's own Growth record page payload: entries, leads to share with, and records shared with them. */
export const ownRecordSchema = z.object({
  memberId: z.string(),
  memberName: z.string(),
  chapterName: z.string(),
  timeZone: z.string(),
  entries: z.array(recordEntrySchema),
  leads: z.array(recordLeadSchema),
  sharedWithMe: z.array(sharedRecordLinkSchema),
});
export type OwnRecord = z.infer<typeof ownRecordSchema>;

/** One visible line of a record shared with a lead: never includes original text or hidden lines. */
export const sharedRecordEntrySchema = z.object({
  key: recordKeySchema,
  kind: z.enum(recordKinds),
  text: z.string(),
  at: z.iso.datetime(),
});
export type SharedRecordEntry = z.infer<typeof sharedRecordEntrySchema>;

/** Another member's record as seen by a lead they shared it with. */
export const sharedRecordSchema = z.object({
  memberId: z.string(),
  owner: shownMemberSchema,
  chapterName: z.string(),
  timeZone: z.string(),
  entries: z.array(sharedRecordEntrySchema),
});
export type SharedRecord = z.infer<typeof sharedRecordSchema>;

/** What rewriting or hiding a line sends: `text: null` resets to original; at least one field must be given. */
export const recordEntryChangeSchema = z
  .strictObject({
    key: recordKeySchema,
    text: oneLine(recordLimits.line).nullable().optional(),
    hidden: z.boolean().optional(),
  })
  .refine((value) => value.text !== undefined || value.hidden !== undefined);
export type RecordEntryChange = z.infer<typeof recordEntryChangeSchema>;

/** What sharing or stopping sharing with a lead sends. */
export const recordShareChangeSchema = z.strictObject({
  shared: z.boolean(),
});
export type RecordShareChange = z.infer<typeof recordShareChangeSchema>;

/** Why a record export was refused (409). */
export const recordRefusedSchema = z.object({
  refused: z.enum(['empty']),
});
export type RecordRefusal = z.infer<typeof recordRefusedSchema>['refused'];

/** Minimal record shape accepted by both CV bullets and PDF exporters. */
export interface ExportableRecord {
  memberName: string;
  chapterName: string;
  timeZone: string;
  entries: readonly {
    kind: RecordKind;
    text: string;
    at: string;
    hidden?: boolean;
  }[];
}

/** Groups visible entries by kind in the canonical order, omitting empty groups. */
export function visibleRecordSections<T extends { kind: RecordKind; hidden?: boolean }>(
  entries: readonly T[],
): { kind: RecordKind; items: T[] }[] {
  const visible = entries.filter((entry) => !entry.hidden);
  return recordKinds
    .map((kind) => ({ kind, items: visible.filter((entry) => entry.kind === kind) }))
    .filter((section) => section.items.length > 0);
}

/** Formats visible record entries as plain-text CV bullet points, grouped by section with dates. */
export function formatCvBullets(
  record: ExportableRecord,
  sectionNames: Record<RecordKind, string>,
): string {
  const zone = timeZoneOrDevice(record.timeZone);
  const sections = visibleRecordSections(record.entries);
  const lines = [`${record.memberName} — Nucleate ${record.chapterName}`];
  for (const { kind, items } of sections) {
    lines.push('', sectionNames[kind]);
    for (const item of items) {
      lines.push(`• ${item.text} (${dayWithYear(new Date(item.at), zone)})`);
    }
  }
  return lines.join('\n') + '\n';
}

/** Builds a safe ASCII filename for a downloaded PDF or CV bullet text file. */
export function recordFilename(
  memberName: string,
  chapterName: string,
  extension: 'pdf' | 'txt',
): string {
  const slug = (words: string) =>
    words
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  const parts = [slug(memberName), slug(chapterName), extension === 'pdf' ? 'record' : 'cv-bullets']
    .filter(Boolean)
    .join('-');
  return `${parts || 'record'}.${extension}`;
}
