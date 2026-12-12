import { emailSchema } from './chapter';
import { inviteRefusals, mostInvitedAtOnce } from './invitation';
import { hasFormulaPrefix } from './partners';
import { roles } from './permissions';
import { idInChapterSchema, oneLine } from './teams';
import { z } from './zod';

/** Maximum payload sizes, row caps, and field bounds for chapter data imports (story 11.5; N4). */
export const importLimits = {
  bytes: 500_000,
  membersMaxBatch: mostInvitedAtOnce,
  membersMaxFileRows: 200,
  eventsMaxRows: 200,
  eventTitle: 160,
  eventLocation: 500,
  eventDescription: 2000,
  eventAttendanceMax: 100_000,
} as const;

export const daySchema = z.iso.date();

export const cleanCell = (cell: string) => cell.trim().replace(/\s+/g, ' ');
export const headerKey = (cell: string) => cleanCell(cell).toLowerCase().replace(/[_-]+/g, ' ');

const safeString = () => z.string().refine((value) => !hasFormulaPrefix(value));
const safeEmailSchema = safeString().pipe(emailSchema());
const safeOneLine = (most: number) => safeString().pipe(oneLine(most));
const safeOptionalLine = (most: number) =>
  safeString().transform(cleanCell).pipe(z.string().max(most));
const safeMultiLine = (most: number) =>
  safeString()
    .transform((words) => words.replace(/\r\n?/g, '\n').trim())
    .pipe(z.string().max(most));

const everyEmailOnce = (people: { email: string }[]) =>
  new Set(people.map(({ email }) => email)).size === people.length;

const importPersonSchema = z.strictObject({
  email: safeEmailSchema,
  role: z.enum(roles),
});

/** Context returned by `GET /api/c/:chapter/imports` for lead verification and chapter calendar date. */
export const importContextSchema = z.object({
  memberId: idInChapterSchema,
  chapterName: z.string(),
  timeZone: z.string(),
  today: daySchema,
});
export type ImportContext = z.infer<typeof importContextSchema>;

/** Request body for `POST /api/c/:chapter/imports/members/preview`. */
export const previewMembersImportSchema = z.strictObject({
  people: z
    .array(importPersonSchema)
    .min(1)
    .max(importLimits.membersMaxBatch)
    .refine(everyEmailOnce),
});
export type PreviewMembersImport = z.infer<typeof previewMembersImportSchema>;

/** Chapter-local readiness status for one member email during preview (never discloses other chapters). */
export const memberPreviewStatuses = ['ready', ...inviteRefusals] as const;
export type MemberPreviewStatus = (typeof memberPreviewStatuses)[number];

/** Response body for `POST /api/c/:chapter/imports/members/preview`. */
export const previewMembersImportResultSchema = z.object({
  memberId: idInChapterSchema,
  statuses: z.array(
    z.object({
      email: z.string(),
      status: z.enum(memberPreviewStatuses),
    }),
  ),
});
export type PreviewMembersImportResult = z.infer<typeof previewMembersImportResultSchema>;

/** Request body for `POST /api/c/:chapter/imports/members`. */
export const confirmMembersImportSchema = z.strictObject({
  requestId: z.uuid(),
  people: z
    .array(importPersonSchema)
    .min(1)
    .max(importLimits.membersMaxBatch)
    .refine(everyEmailOnce),
});
export type ConfirmMembersImport = z.infer<typeof confirmMembersImportSchema>;

/** Response body for `POST /api/c/:chapter/imports/members`. */
export const confirmMembersImportResultSchema = z.object({
  memberId: idInChapterSchema,
  invitedCount: z.number().int().min(0),
});
export type ConfirmMembersImportResult = z.infer<typeof confirmMembersImportResultSchema>;

/** Refusal returned when an idempotency `requestId` is reused with a different payload. */
export const importRequestChangedSchema = z.object({
  refused: z.literal('changed'),
});
export type ImportRequestChanged = z.infer<typeof importRequestChangedSchema>;

/** One validated past event sent to `POST /api/c/:chapter/imports/events`. */
export const importPastEventRowSchema = z.strictObject({
  title: safeOneLine(importLimits.eventTitle),
  date: daySchema,
  attendance: z.number().int().min(0).max(importLimits.eventAttendanceMax),
  signups: z.number().int().min(0).max(importLimits.eventAttendanceMax).nullable().optional(),
  location: safeOptionalLine(importLimits.eventLocation).optional().default(''),
  description: safeMultiLine(importLimits.eventDescription).optional().default(''),
});
export type ImportPastEventRow = z.infer<typeof importPastEventRowSchema>;

/** Request body for `POST /api/c/:chapter/imports/events`. */
export const importPastEventsSchema = z.strictObject({
  requestId: z.uuid(),
  events: z.array(importPastEventRowSchema).min(1).max(importLimits.eventsMaxRows),
});
export type ImportPastEvents = z.infer<typeof importPastEventsSchema>;

/** Refusal returned by `POST /api/c/:chapter/imports/events` when a date is in the future or a requestId payload changed. */
export const importEventsRefusedSchema = z.object({
  refused: z.enum(['futureDate', 'changed']),
});
export type ImportEventsRefused = z.infer<typeof importEventsRefusedSchema>;

/** Response body for `POST /api/c/:chapter/imports/events`. */
export const importPastEventsResultSchema = z.object({
  memberId: idInChapterSchema,
  importedCount: z.number().int().min(0),
  events: z.array(
    z.object({
      id: idInChapterSchema,
      title: z.string(),
      date: daySchema,
      attendance: z.number().int().min(0),
      signups: z.number().int().min(0).nullable(),
    }),
  ),
});
export type ImportPastEventsResult = z.infer<typeof importPastEventsResultSchema>;
