import {
  optionalBusinessEmailSchema,
  partnerLimits,
  partnerNameKey,
  type PartnerStage,
} from './partners';
import { z } from './zod';

/** A parsed spreadsheet row ready for user preview before anything is saved. */
export interface ParsedPartnerRow {
  rowNumber: number;
  organisation: string;
  ask: string;
  stage: PartnerStage;
  ownerName: string;
  contactName: string;
  contactRole: string;
  contactEmail: string;
  contactSource: string;
  lastContactedAt: string | null;
  errors: string[];
}

export type SpreadsheetFileError =
  'empty' | 'tooLarge' | 'tooManyRows' | 'missingOrganisationColumn';

/** Full preview produced by parsing a CSV or TSV spreadsheet file in the browser. */
export interface ParsedPartnersSpreadsheet {
  ok: boolean;
  fileError?: SpreadsheetFileError;
  rows: ParsedPartnerRow[];
  validCount: number;
  errorCount: number;
  organisationCount: number;
  contactCount: number;
}

type ColumnKey =
  | 'organisation'
  | 'ask'
  | 'stage'
  | 'owner'
  | 'contactName'
  | 'contactRole'
  | 'contactEmail'
  | 'contactSource'
  | 'lastContactedAt';

const headerAliases: Record<string, ColumnKey> = {
  organisation: 'organisation',
  organization: 'organisation',
  org: 'organisation',
  company: 'organisation',
  partner: 'organisation',
  sponsor: 'organisation',
  ask: 'ask',
  'asking for': 'ask',
  'what we are asking for': 'ask',
  request: 'ask',
  stage: 'stage',
  status: 'stage',
  'pipeline stage': 'stage',
  owner: 'owner',
  'owner name': 'owner',
  contact: 'contactName',
  'contact name': 'contactName',
  person: 'contactName',
  'full name': 'contactName',
  role: 'contactRole',
  title: 'contactRole',
  'job title': 'contactRole',
  'contact role': 'contactRole',
  position: 'contactRole',
  email: 'contactEmail',
  'contact email': 'contactEmail',
  'business email': 'contactEmail',
  'work email': 'contactEmail',
  source: 'contactSource',
  'contact source': 'contactSource',
  origin: 'contactSource',
  provenance: 'contactSource',
  'where we got their details': 'contactSource',
  'last contact': 'lastContactedAt',
  'last contact date': 'lastContactedAt',
  'last contacted': 'lastContactedAt',
  last_contacted_at: 'lastContactedAt',
};

const stageAliases: Record<string, PartnerStage> = {
  lead: 'lead',
  contacted: 'contacted',
  'in conversation': 'in_conversation',
  in_conversation: 'in_conversation',
  'in-conversation': 'in_conversation',
  proposal: 'proposal',
  committed: 'committed',
  lost: 'lost',
};

const formulaStart = /^[=+@\t\r]/;
const daySchema = z.iso.date();

const clean = (cell: string) => cell.trim().replace(/\s+/g, ' ');
const headerKey = (cell: string) => clean(cell).toLowerCase().replace(/[_-]+/g, ' ');

/** Detect comma, semicolon or tab delimiter from the header line outside quotes. */
function detectDelimiter(text: string): ',' | ';' | '\t' {
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;
  let tabs = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (inQuotes && text[i + 1] === '"') i++;
      else inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === '\n' || ch === '\r') break;
      if (ch === ',') commas++;
      else if (ch === ';') semicolons++;
      else if (ch === '\t') tabs++;
    }
  }
  if (tabs > commas && tabs >= semicolons) return '\t';
  if (semicolons > commas) return ';';
  return ',';
}

/** RFC-4180 CSV/TSV parser supporting quoted fields, escaped quotes, and embedded line breaks. */
export function parseDelimitedRows(input: string): string[][] {
  const text = input.startsWith('\uFEFF') ? input.slice(1) : input;
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === undefined) continue;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      if (row.some((value) => value.trim() !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== '')) rows.push(row);
  return rows;
}

/** Parse and validate a CSV/TSV spreadsheet of partner organisations and business contacts for preview. */
export function parsePartnersSpreadsheet(
  input: string,
  byteLength = new TextEncoder().encode(input).byteLength,
): ParsedPartnersSpreadsheet {
  if (byteLength > partnerLimits.importBytes) {
    return {
      ok: false,
      fileError: 'tooLarge',
      rows: [],
      validCount: 0,
      errorCount: 0,
      organisationCount: 0,
      contactCount: 0,
    };
  }
  const rawRows = parseDelimitedRows(input);
  const [headerRow, ...dataRows] = rawRows;
  if (!headerRow || dataRows.length === 0) {
    return {
      ok: false,
      fileError: 'empty',
      rows: [],
      validCount: 0,
      errorCount: 0,
      organisationCount: 0,
      contactCount: 0,
    };
  }
  if (dataRows.length > partnerLimits.importRows) {
    return {
      ok: false,
      fileError: 'tooManyRows',
      rows: [],
      validCount: 0,
      errorCount: 0,
      organisationCount: 0,
      contactCount: 0,
    };
  }

  const columns = new Map<ColumnKey, number>();
  headerRow.forEach((heading, index) => {
    const mapped = headerAliases[headerKey(heading)];
    if (mapped && !columns.has(mapped)) columns.set(mapped, index);
  });
  if (!columns.has('organisation')) {
    return {
      ok: false,
      fileError: 'missingOrganisationColumn',
      rows: [],
      validCount: 0,
      errorCount: 0,
      organisationCount: 0,
      contactCount: 0,
    };
  }

  const valueAt = (cells: string[], key: ColumnKey) => {
    const idx = columns.get(key);
    return idx === undefined ? '' : (cells[idx] ?? '');
  };

  const rows: ParsedPartnerRow[] = [];
  const validOrgs = new Set<string>();
  let validCount = 0;
  let errorCount = 0;
  let contactCount = 0;

  dataRows.forEach((cells, index) => {
    const errors: string[] = [];
    const rawOrg = valueAt(cells, 'organisation').trim();
    const rawAsk = valueAt(cells, 'ask').trim();
    const rawStage = valueAt(cells, 'stage').trim();
    const rawOwner = valueAt(cells, 'owner').trim();
    const rawContactName = valueAt(cells, 'contactName').trim();
    const rawContactRole = valueAt(cells, 'contactRole').trim();
    const rawContactEmail = valueAt(cells, 'contactEmail').trim();
    const rawContactSource = valueAt(cells, 'contactSource').trim();
    const rawLastContact = valueAt(cells, 'lastContactedAt').trim();

    const textCells = [
      rawOrg,
      rawAsk,
      rawOwner,
      rawContactName,
      rawContactRole,
      rawContactEmail,
      rawContactSource,
    ];
    if (textCells.some((value) => formulaStart.test(value))) {
      errors.push('Cells cannot start with =, + or @.');
    }

    const organisation = clean(rawOrg);
    const ask = rawAsk.replace(/\r\n?/g, '\n');
    const ownerName = clean(rawOwner);
    const contactName = clean(rawContactName);
    const contactRole = clean(rawContactRole);
    const contactEmailRaw = rawContactEmail.toLowerCase();
    const contactSource = clean(rawContactSource);

    if (!organisation) errors.push('Missing organisation name.');
    else if (organisation.length > partnerLimits.name) {
      errors.push(`Organisation name exceeds ${partnerLimits.name} characters.`);
    }
    if (ask.length > partnerLimits.ask) {
      errors.push(`Ask exceeds ${partnerLimits.ask} characters.`);
    }

    let stage: PartnerStage = 'lead';
    if (rawStage) {
      const mapped = stageAliases[clean(rawStage).toLowerCase()];
      if (!mapped) errors.push(`Unknown stage “${rawStage}”.`);
      else stage = mapped;
    }

    if (contactName.length > partnerLimits.contactName) {
      errors.push(`Contact name exceeds ${partnerLimits.contactName} characters.`);
    }
    if (contactRole.length > partnerLimits.contactRole) {
      errors.push(`Contact role exceeds ${partnerLimits.contactRole} characters.`);
    }
    if (contactSource.length > partnerLimits.contactSource) {
      errors.push(`Contact source exceeds ${partnerLimits.contactSource} characters.`);
    }

    let contactEmail = '';
    if (contactEmailRaw) {
      const parsedEmail = optionalBusinessEmailSchema.safeParse(contactEmailRaw);
      if (!parsedEmail.success) errors.push(`Invalid email “${rawContactEmail}”.`);
      else contactEmail = parsedEmail.data;
    }

    if ((contactRole || contactEmail || contactSource) && !contactName) {
      errors.push('Contact details need a contact name.');
    }

    let lastContactedAt: string | null = null;
    if (rawLastContact) {
      const parsedDay = daySchema.safeParse(rawLastContact);
      if (!parsedDay.success) errors.push(`Invalid date “${rawLastContact}” (use YYYY-MM-DD).`);
      else lastContactedAt = parsedDay.data;
    }

    if (errors.length === 0) {
      validCount++;
      validOrgs.add(partnerNameKey(organisation));
      if (contactName) contactCount++;
    } else {
      errorCount++;
    }

    rows.push({
      rowNumber: index + 2,
      organisation,
      ask,
      stage,
      ownerName,
      contactName,
      contactRole,
      contactEmail,
      contactSource,
      lastContactedAt,
      errors,
    });
  });

  return {
    ok: validCount > 0,
    rows,
    validCount,
    errorCount,
    organisationCount: validOrgs.size,
    contactCount,
  };
}
