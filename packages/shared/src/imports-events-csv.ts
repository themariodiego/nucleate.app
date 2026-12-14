import { cleanCell, daySchema, headerKey, importLimits } from './imports-schemas';
import { hasFormulaPrefix } from './partners';
import { parseDelimitedRows } from './partners-csv';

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

    const title = cleanCell(rawTitleCell);
    const rawDate = rawDateCell.trim();
    const rawAttendance = rawAttendanceCell.trim();
    const rawSignups = rawSignupsCell.trim();
    const location = cleanCell(rawLocationCell);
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
