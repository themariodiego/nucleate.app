import { dayWithYear, timeZoneOrDevice } from './dates';
import { visibleRecordSections, type ExportableRecord, type RecordKind } from './record';

// Zero-dependency PDF 1.4 generator for a member's contribution record (story 9.1).
// Uses the built-in Helvetica and Helvetica-Bold Type 1 fonts with WinAnsiEncoding so any PDF
// viewer renders crisp text with European accents, punctuation and multi-page wrapping.

const PAGE_WIDTH = 595; // A4 portrait width in points
const PAGE_HEIGHT = 842; // A4 portrait height in points
const MARGIN_X = 56;
const MARGIN_TOP = 64;
const MARGIN_BOTTOM = 56;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;

const WIN_ANSI_EXTRA: Record<number, number> = {
  0x20ac: 0x80, // €
  0x2026: 0x85, // …
  0x2018: 0x91, // ‘
  0x2019: 0x92, // ’
  0x201c: 0x93, // “
  0x201d: 0x94, // ”
  0x2022: 0x95, // •
  0x2013: 0x96, // –
  0x2014: 0x97, // —
};

/** Encodes a string as a WinAnsi PDF literal string, escaping special PDF bytes and using octal above 0x7E. */
function pdfString(text: string): string {
  let out = '(';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0x3f;
    let byte: number;
    if (code >= 0x20 && code <= 0x7e) {
      byte = code;
    } else if (code >= 0xa0 && code <= 0xff) {
      byte = code;
    } else if (WIN_ANSI_EXTRA[code] !== undefined) {
      byte = WIN_ANSI_EXTRA[code];
    } else {
      // Fall back to ASCII base letter when possible (e.g. Polish ł -> l, Czech č -> c).
      const folded = ch
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .codePointAt(0);
      byte = folded && folded >= 0x20 && folded <= 0x7e ? folded : 0x3f;
    }
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) {
      out += '\\' + String.fromCharCode(byte);
    } else if (byte >= 0x20 && byte <= 0x7e) {
      out += String.fromCharCode(byte);
    } else {
      out += '\\' + byte.toString(8).padStart(3, '0');
    }
  }
  return out + ')';
}

/** Conservative character-width wrap in points for Helvetica so lines never clip off the right margin. */
function wrapText(text: string, fontSize: number, maxWidth: number): string[] {
  const avgChar = fontSize * 0.54;
  const maxChars = Math.max(12, Math.floor(maxWidth / avgChar));
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
      }
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ' ' + word;
    } else {
      lines.push(current);
      if (word.length <= maxChars) {
        current = word;
      } else {
        for (let i = 0; i < word.length; i += maxChars) {
          lines.push(word.slice(i, i + maxChars));
        }
        current = '';
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

interface DrawState {
  pages: string[][];
  ops: string[];
  y: number;
}

function startPage(state: DrawState) {
  state.ops = [];
  state.pages.push(state.ops);
  state.y = PAGE_HEIGHT - MARGIN_TOP;
}

function ensureRoom(state: DrawState, needed: number) {
  if (state.y - needed < MARGIN_BOTTOM) startPage(state);
}

function drawText(
  state: DrawState,
  text: string,
  x: number,
  font: 'F1' | 'F2',
  size: number,
  gray = 0,
) {
  state.ops.push(
    `${gray.toFixed(2)} g BT /${font} ${size} Tf 1 0 0 1 ${x.toFixed(1)} ${state.y.toFixed(1)} Tm ${pdfString(text)} Tj ET`,
  );
}

function drawRule(state: DrawState) {
  state.ops.push(
    `0.88 G 0.75 w ${MARGIN_X} ${state.y.toFixed(1)} m ${(PAGE_WIDTH - MARGIN_X).toFixed(1)} ${state.y.toFixed(1)} l S`,
  );
}

/**
 * Generates a standards-compliant PDF 1.4 document of a member's visible contribution record.
 * Hidden entries are always excluded.
 */
export function buildRecordPdf(
  record: ExportableRecord,
  sectionNames: Record<RecordKind, string>,
  generatedAt = new Date(),
): Uint8Array {
  const zone = timeZoneOrDevice(record.timeZone);
  const sections = visibleRecordSections(record.entries);
  const state: DrawState = { pages: [], ops: [], y: 0 };
  startPage(state);

  // Header: member name, chapter subtitle and date exported.
  for (const line of wrapText(record.memberName, 20, CONTENT_WIDTH)) {
    drawText(state, line, MARGIN_X, 'F2', 20, 0);
    state.y -= 24;
  }
  for (const line of wrapText(
    `Nucleate ${record.chapterName} — Contribution record (${dayWithYear(generatedAt, zone)})`,
    10.5,
    CONTENT_WIDTH,
  )) {
    drawText(state, line, MARGIN_X, 'F1', 10.5, 0.36);
    state.y -= 14;
  }
  drawRule(state);
  state.y -= 22;

  for (const { kind, items } of sections) {
    ensureRoom(state, 46);
    drawText(state, sectionNames[kind], MARGIN_X, 'F2', 13, 0);
    state.y -= 18;
    for (const item of items) {
      const dateText = dayWithYear(new Date(item.at), zone);
      const wrapped = wrapText(`${item.text} (${dateText})`, 10.5, CONTENT_WIDTH - 14);
      ensureRoom(state, wrapped.length * 15 + 6);
      wrapped.forEach((line, index) => {
        if (index === 0) drawText(state, '•', MARGIN_X, 'F1', 10.5, 0.36);
        drawText(state, line, MARGIN_X + 12, 'F1', 10.5, 0);
        state.y -= 15;
      });
      state.y -= 4;
    }
    state.y -= 10;
  }

  // Add subtle page numbers when the record spans multiple pages.
  if (state.pages.length > 1) {
    state.pages.forEach((ops, index) => {
      const label = `Page ${index + 1} of ${state.pages.length}`;
      ops.push(`0.45 g BT /F1 9 Tf 1 0 0 1 ${MARGIN_X} 28 Tm ${pdfString(label)} Tj ET`);
    });
  }

  // Assemble PDF objects:
  // 1: Catalog, 2: Pages, 3: Helvetica, 4: Helvetica-Bold, then pairs of (Page, Content stream).
  const objects: string[] = [];
  const pageObjectIds: number[] = [];
  const firstPageId = 5;
  for (let i = 0; i < state.pages.length; i++) {
    pageObjectIds.push(firstPageId + i * 2);
  }
  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjectIds.length} >>\nendobj\n`,
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`,
  );
  objects.push(
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`,
  );
  state.pages.forEach((ops, index) => {
    const pageId = firstPageId + index * 2;
    const contentId = pageId + 1;
    const stream = ops.join('\n') + '\n';
    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}endstream\nendobj\n`,
    );
  });

  // Compute exact byte offsets for the xref table (pure 7-bit ASCII bytes, length === byteLength).
  const chunks: string[] = ['%PDF-1.4\n'];
  const offsets: number[] = [];
  let position = chunks[0]?.length ?? 0;
  for (const obj of objects) {
    offsets.push(position);
    chunks.push(obj);
    position += obj.length;
  }
  const xrefStart = position;
  const xref = [
    'xref',
    `0 ${objects.length + 1}`,
    '0000000000 65535 f ',
    ...offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n `),
    'trailer',
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(xrefStart),
    '%%EOF\n',
  ].join('\n');
  chunks.push(xref);

  return new TextEncoder().encode(chunks.join(''));
}
