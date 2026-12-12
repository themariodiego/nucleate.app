import { emailSchema } from './chapter';
import { cleanCell, headerKey, importLimits } from './imports-schemas';
import { hasFormulaPrefix } from './partners';
import { parseDelimitedRows } from './partners-csv';
import type { Role } from './permissions';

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
      const mappedRole = memberRoleAliases.get(cleanCell(rawRole).toLowerCase());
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
