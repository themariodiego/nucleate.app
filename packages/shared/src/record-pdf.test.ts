import { describe, expect, it } from 'vitest';
import type { RecordKind } from './record';
import { buildRecordPdf } from './record-pdf';

const sections: Record<RecordKind, string> = {
  task: 'Tasks finished',
  event: 'Events crewed',
  role: 'Roles held',
  playbook: 'Playbooks written',
};

describe('buildRecordPdf', () => {
  it('generates a valid PDF 1.4 with exact xref offsets, visible rewritten lines, and no hidden lines', () => {
    const bytes = buildRecordPdf(
      {
        memberName: 'Carl Example',
        chapterName: 'Gamma',
        timeZone: 'Europe/Copenhagen',
        entries: [
          {
            kind: 'task',
            text: 'Built sponsor deck (20 founders) & 100% \\ready',
            at: '2026-12-11T12:00:00Z',
            hidden: false,
          },
          {
            kind: 'playbook',
            text: 'Hidden internal playbook',
            at: '2026-11-15T12:00:00Z',
            hidden: true,
          },
        ],
      },
      sections,
      new Date('2026-12-11T12:00:00Z'),
    );
    const pdf = new TextDecoder('latin1').decode(bytes);
    expect(pdf.startsWith('%PDF-1.4\n')).toBe(true);
    expect(pdf.endsWith('%%EOF\n')).toBe(true);
    expect(pdf).toContain('(Carl Example)');
    expect(pdf).toContain('Nucleate Gamma');
    // Parentheses and backslashes inside PDF strings must be escaped.
    expect(pdf).toContain('Built sponsor deck \\(20 founders\\) & 100% \\\\ready');
    expect(pdf).not.toContain('Hidden internal playbook');

    // Verify startxref and every object's byte offset in the xref table.
    const startXrefMatch = /startxref\n(\d+)\n%%EOF/.exec(pdf);
    expect(startXrefMatch).not.toBeNull();
    const xrefPos = Number(startXrefMatch?.[1]);
    expect(pdf.slice(xrefPos, xrefPos + 4)).toBe('xref');
    const offsets = [...pdf.slice(xrefPos).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) =>
      Number(m[1]),
    );
    expect(offsets).toHaveLength(6); // 4 base objects + 1 page + 1 content stream
    offsets.forEach((offset, index) => {
      expect(pdf.slice(offset, offset + 10)).toMatch(new RegExp(`^${index + 1} 0 obj\\n`));
    });
  });

  it('encodes Danish/European accents and WinAnsi punctuation safely and paginates long records', () => {
    const manyEntries = Array.from({ length: 45 }, (_, index) => ({
      kind: 'task' as const,
      text: `Organised workshop #${index + 1} in København — “Åben dag” for Øresund team`,
      at: '2026-12-11T12:00:00Z',
      hidden: false,
    }));
    const bytes = buildRecordPdf(
      {
        memberName: 'Åse Østergård',
        chapterName: 'Danmark',
        timeZone: 'Europe/Copenhagen',
        entries: manyEntries,
      },
      sections,
      new Date('2026-12-11T12:00:00Z'),
    );
    const pdf = new TextDecoder('latin1').decode(bytes);
    // Multi-page PDF includes Page count > 1 and page footer.
    expect(pdf).toMatch(/\/Count [2-9]/);
    expect(pdf).toContain('(Page 1 of ');
    // WinAnsi octal encoding for ø (0xF8 = \370), Å (0xC5 = \305), em-dash (0x97 = \227).
    expect(pdf).toContain('\\370');
    expect(pdf).toContain('\\305');
    expect(pdf).toContain('\\227');
  });

  it('wraps a long chapter subtitle across multiple lines without clipping', () => {
    const longChapter =
      'Greater Metropolitan Life Sciences and Bioentrepreneurship Regional Chapter';
    const bytes = buildRecordPdf(
      {
        memberName: 'Carl Example',
        chapterName: longChapter,
        timeZone: 'Europe/Copenhagen',
        entries: [
          {
            kind: 'role',
            text: 'Coordinator',
            at: '2026-12-11T12:00:00Z',
            hidden: false,
          },
        ],
      },
      sections,
      new Date('2026-12-11T12:00:00Z'),
    );
    const pdf = new TextDecoder('latin1').decode(bytes);
    // Subtitle should be wrapped into at least two /F1 10.5 lines above the rule.
    const subtitleLines = [...pdf.matchAll(/0\.36 g BT \/F1 10\.5 Tf .+ Tj ET/g)];
    expect(subtitleLines.length).toBeGreaterThanOrEqual(2);
    expect(pdf).toContain('Contribution record');
  });
});
