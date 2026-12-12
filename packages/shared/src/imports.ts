import { emailSchema } from './chapter';
import { inviteRefusals, mostInvitedAtOnce } from './invitation';
import { hasFormulaPrefix } from './partners';
import { parseDelimitedRows } from './partners-csv';
import { roles, type Role } from './permissions';
import { idInChapterSchema, oneLine } from './teams';
import { z } from './zod';

export { hasFormulaPrefix } from './partners';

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

const daySchema = z.iso.date();

const clean = (cell: string) => cell.trim().replace(/\s+/g, ' ');
const headerKey = (cell: string) => clean(cell).toLowerCase().replace(/[_-]+/g, ' ');

const safeString = () => z.string().refine((value) => !hasFormulaPrefix(value));
const safeEmailSchema = safeString().pipe(emailSchema());
const safeOneLine = (most: number) => safeString().pipe(oneLine(most));
const safeOptionalLine = (most: number) => safeString().transform(clean).pipe(z.string().max(most));
const safeMultiLine = (most: number) =>
  safeString()
    .transform((words) => words.replace(/\r\n?/g, '\n').trim())
    .pipe(z.string().max(most));

// ─── Members import CSV/TSV parsing (AC1) ────────────────────────────────────────────

type MemberColumnKey = 'email' | 'role';

const memberHeaderAliases = new Map<string, MemberColumnKey>([
  ['email', 'email'],
  ['email address', 'email'],
  ['e mail', 'email'],
  ['mail', 'email'],
  ['member email', 'email'],
  ['role', 'role'],
  ['chapter role', 'role'],
]);

const memberRoleAliases = new Map<string, Role>([
  ['member', 'member'],
  ['coordinator', 'coordinator'],
  ['lead', 'lead'],
]);

/** Typed validation problem for one row in a members import file. */
export type MemberImportRowError =
  | { code: 'formulaPrefix' }
  | { code: 'missingEmail' }
  | { code: 'invalidEmail'; value: string }
  | { code: 'invalidRole'; value: string }
  | { code: 'duplicateEmail' };

/** File-level problem preventing a members import file from being previewed or confirmed. */
export type MemberImportFileError =
  'empty' | 'tooLarge' | 'tooManyRows' | 'tooManyMembers' | 'missingEmailColumn';

/** One parsed row of a members CSV/TSV file before chapter-local preview checks. */
export interface ParsedMemberImportRow {
  rowNumber: number;
  email: string;
  rawEmail: string;
  role: Role;
  errors: MemberImportRowError[];
}

/** Full client-side parse result for a members CSV/TSV file. */
export interface ParsedMembersSpreadsheet {
  ok: boolean;
  fileError?: MemberImportFileError;
  rows: ParsedMemberImportRow[];
  validCount: number;
  errorCount: number;
}

/** Parses and validates a CSV/TSV file of chapter members to invite (AC1). */
export function parseMembersImportSpreadsheet(
  input: string,
  byteLength = new TextEncoder().encode(input).byteLength,
): ParsedMembersSpreadsheet {
  if (byteLength > importLimits.bytes) {
    return { ok: false, fileError: 'tooLarge', rows: [], validCount: 0, errorCount: 0 };
  }
  const rawRows = parseDelimitedRows(input);
  const [headerRow, ...dataRows] = rawRows;
  if (!headerRow || dataRows.length === 0) {
    return { ok: false, fileError: 'empty', rows: [], validCount: 0, errorCount: 0 };
  }
  if (dataRows.length > importLimits.membersMaxFileRows) {
    return { ok: false, fileError: 'tooManyRows', rows: [], validCount: 0, errorCount: 0 };
  }

  const columns = new Map<MemberColumnKey, number>();
  headerRow.forEach((heading, index) => {
    const mapped = memberHeaderAliases.get(headerKey(heading));
    if (mapped && !columns.has(mapped)) columns.set(mapped, index);
  });
  if (!columns.has('email')) {
    return {
      ok: false,
      fileError: 'missingEmailColumn',
      rows: [],
      validCount: 0,
      errorCount: 0,
    };
  }

  const valueAt = (cells: string[], key: MemberColumnKey) => {
    const idx = columns.get(key);
    return idx === undefined ? '' : (cells[idx] ?? '');
  };

  const rows: ParsedMemberImportRow[] = [];
  const seenEmails = new Set<string>();
  let validCount = 0;
  let errorCount = 0;

  dataRows.forEach((cells, index) => {
    const errors: MemberImportRowError[] = [];
    const rawEmailCell = valueAt(cells, 'email');
    const rawRoleCell = valueAt(cells, 'role');

    if (hasFormulaPrefix(rawEmailCell) || hasFormulaPrefix(rawRoleCell)) {
      errors.push({ code: 'formulaPrefix' });
    }

    const rawEmail = rawEmailCell.trim();
    const rawRole = rawRoleCell.trim();

    let email = '';
    if (!rawEmail) {
      errors.push({ code: 'missingEmail' });
    } else {
      const parsed = emailSchema().safeParse(rawEmail);
      if (!parsed.success) {
        errors.push({ code: 'invalidEmail', value: rawEmail });
      } else {
        email = parsed.data;
        if (seenEmails.has(email)) {
          errors.push({ code: 'duplicateEmail' });
        } else {
          seenEmails.add(email);
        }
      }
    }

    let role: Role = 'member';
    if (rawRole) {
      const mappedRole = memberRoleAliases.get(clean(rawRole).toLowerCase());
      if (!mappedRole) errors.push({ code: 'invalidRole', value: rawRole });
      else role = mappedRole;
    }

    if (errors.length === 0) validCount++;
    else errorCount++;

    rows.push({
      rowNumber: index + 2,
      email,
      rawEmail,
      role,
      errors,
    });
  });

  if (validCount > importLimits.membersMaxBatch) {
    return {
      ok: false,
      fileError: 'tooManyMembers',
      rows,
      validCount,
      errorCount,
    };
  }

  return {
    ok: validCount > 0,
    rows,
    validCount,
    errorCount,
  };
}

// ─── Past events import CSV/TSV parsing (AC2) ────────────────────────────────────────

type EventColumnKey = 'title' | 'date' | 'attendance' | 'signups' | 'location' | 'description';

const eventHeaderAliases = new Map<string, EventColumnKey>([
  ['title', 'title'],
  ['event', 'title'],
  ['event title', 'title'],
  ['name', 'title'],
  ['event name', 'title'],
  ['date', 'date'],
  ['event date', 'date'],
  ['day', 'date'],
  ['attendance', 'attendance'],
  ['attended', 'attendance'],
  ['attendees', 'attendance'],
  ['headcount', 'attendance'],
  ['sign ups', 'signups'],
  ['signups', 'signups'],
  ['signed up', 'signups'],
  ['registrations', 'signups'],
  ['rsvps', 'signups'],
  ['location', 'location'],
  ['where', 'location'],
  ['venue', 'location'],
  ['notes', 'description'],
  ['description', 'description'],
  ['summary', 'description'],
  ['details', 'description'],
]);

/** Typed validation problem for one row in a past events import file. */
export type PastEventRowError =
  | { code: 'formulaPrefix' }
  | { code: 'missingTitle' }
  | { code: 'titleTooLong'; max: number }
  | { code: 'missingDate' }
  | { code: 'invalidDate'; value: string }
  | { code: 'futureDate'; value: string }
  | { code: 'missingAttendance' }
  | { code: 'invalidAttendance'; value: string }
  | { code: 'invalidSignups'; value: string }
  | { code: 'locationTooLong'; max: number }
  | { code: 'descriptionTooLong'; max: number };

/** File-level problem preventing a past events import file from being previewed or imported. */
export type PastEventFileError = 'empty' | 'tooLarge' | 'tooManyRows' | 'missingRequiredColumns';

/** One parsed row of a past events CSV/TSV file ready for preview before saving. */
export interface ParsedPastEventRow {
  rowNumber: number;
  title: string;
  date: string;
  attendance: number | null;
  signups: number | null;
  location: string;
  description: string;
  errors: PastEventRowError[];
}

/** Full client-side parse result for a past events CSV/TSV file. */
export interface ParsedPastEventsSpreadsheet {
  ok: boolean;
  fileError?: PastEventFileError;
  missingColumns?: ('title' | 'date' | 'attendance')[];
  rows: ParsedPastEventRow[];
  validCount: number;
  errorCount: number;
}

const nonNegativeIntPattern = /^\d+$/;

function parseNonNegativeInt(raw: string): number | null {
  if (!nonNegativeIntPattern.test(raw)) return null;
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 0 || parsed > importLimits.eventAttendanceMax) {
    return null;
  }
  return parsed;
}

/** Parses and validates a CSV/TSV file of past chapter events against the chapter's `today` (`YYYY-MM-DD`). */
export function parsePastEventsSpreadsheet(
  input: string,
  today: string,
  byteLength = new TextEncoder().encode(input).byteLength,
): ParsedPastEventsSpreadsheet {
  if (byteLength > importLimits.bytes) {
    return { ok: false, fileError: 'tooLarge', rows: [], validCount: 0, errorCount: 0 };
  }
  const rawRows = parseDelimitedRows(input);
  const [headerRow, ...dataRows] = rawRows;
  if (!headerRow || dataRows.length === 0) {
    return { ok: false, fileError: 'empty', rows: [], validCount: 0, errorCount: 0 };
  }
  if (dataRows.length > importLimits.eventsMaxRows) {
    return { ok: false, fileError: 'tooManyRows', rows: [], validCount: 0, errorCount: 0 };
  }

  const columns = new Map<EventColumnKey, number>();
  headerRow.forEach((heading, index) => {
    const mapped = eventHeaderAliases.get(headerKey(heading));
    if (mapped && !columns.has(mapped)) columns.set(mapped, index);
  });
  const missingColumns = (['title', 'date', 'attendance'] as const).filter(
    (key) => !columns.has(key),
  );
  if (missingColumns.length > 0) {
    return {
      ok: false,
      fileError: 'missingRequiredColumns',
      missingColumns,
      rows: [],
      validCount: 0,
      errorCount: 0,
    };
  }

  const valueAt = (cells: string[], key: EventColumnKey) => {
    const idx = columns.get(key);
    return idx === undefined ? '' : (cells[idx] ?? '');
  };

  const rows: ParsedPastEventRow[] = [];
  let validCount = 0;
  let errorCount = 0;

  dataRows.forEach((cells, index) => {
    const errors: PastEventRowError[] = [];
    const rawTitleCell = valueAt(cells, 'title');
    const rawDateCell = valueAt(cells, 'date');
    const rawAttendanceCell = valueAt(cells, 'attendance');
    const rawSignupsCell = valueAt(cells, 'signups');
    const rawLocationCell = valueAt(cells, 'location');
    const rawDescriptionCell = valueAt(cells, 'description');

    if (
      hasFormulaPrefix(rawTitleCell) ||
      hasFormulaPrefix(rawLocationCell) ||
      hasFormulaPrefix(rawDescriptionCell)
    ) {
      errors.push({ code: 'formulaPrefix' });
    }

    const title = clean(rawTitleCell);
    const rawDate = rawDateCell.trim();
    const rawAttendance = rawAttendanceCell.trim();
    const rawSignups = rawSignupsCell.trim();
    const location = clean(rawLocationCell);
    const description = rawDescriptionCell.replace(/\r\n?/g, '\n').trim();

    if (!title) {
      errors.push({ code: 'missingTitle' });
    } else if (title.length > importLimits.eventTitle) {
      errors.push({ code: 'titleTooLong', max: importLimits.eventTitle });
    }

    let date = '';
    if (!rawDate) {
      errors.push({ code: 'missingDate' });
    } else {
      const parsedDate = daySchema.safeParse(rawDate);
      if (!parsedDate.success) {
        errors.push({ code: 'invalidDate', value: rawDate });
      } else if (parsedDate.data > today) {
        date = parsedDate.data;
        errors.push({ code: 'futureDate', value: rawDate });
      } else {
        date = parsedDate.data;
      }
    }

    let attendance: number | null = null;
    if (!rawAttendance) {
      errors.push({ code: 'missingAttendance' });
    } else {
      const parsedAttendance = parseNonNegativeInt(rawAttendance);
      if (parsedAttendance === null) {
        errors.push({ code: 'invalidAttendance', value: rawAttendance });
      } else {
        attendance = parsedAttendance;
      }
    }

    let signups: number | null = null;
    if (rawSignups) {
      const parsedSignups = parseNonNegativeInt(rawSignups);
      if (parsedSignups === null) {
        errors.push({ code: 'invalidSignups', value: rawSignups });
      } else {
        signups = parsedSignups;
      }
    }

    if (location.length > importLimits.eventLocation) {
      errors.push({ code: 'locationTooLong', max: importLimits.eventLocation });
    }
    if (description.length > importLimits.eventDescription) {
      errors.push({ code: 'descriptionTooLong', max: importLimits.eventDescription });
    }

    if (errors.length === 0) validCount++;
    else errorCount++;

    rows.push({
      rowNumber: index + 2,
      title,
      date,
      attendance,
      signups,
      location,
      description,
      errors,
    });
  });

  return {
    ok: validCount > 0,
    rows,
    validCount,
    errorCount,
  };
}

// ─── API schemas (strict at server edge) ─────────────────────────────────────────────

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

/** Refusal returned by `POST /api/c/:chapter/imports/events` when a date is in the chapter's future. */
export const importEventsRefusedSchema = z.object({
  refused: z.literal('futureDate'),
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
