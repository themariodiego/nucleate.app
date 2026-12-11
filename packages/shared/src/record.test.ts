import { describe, expect, it } from 'vitest';
import {
  formatCvBullets,
  recordEntryChangeSchema,
  recordFilename,
  recordLimits,
  recordShareChangeSchema,
  visibleRecordSections,
  type RecordKind,
} from './record';

const sections: Record<RecordKind, string> = {
  task: 'Tasks finished',
  event: 'Events crewed',
  role: 'Roles held',
  playbook: 'Playbooks written',
};

describe('record schemas', () => {
  it('validates entry changes and rejects empty or over-long rewrites', () => {
    expect(recordEntryChangeSchema.safeParse({ key: 'task:1', text: 'Led outreach' }).success).toBe(
      true,
    );
    expect(recordEntryChangeSchema.safeParse({ key: 'task:1', text: null }).success).toBe(true);
    expect(recordEntryChangeSchema.safeParse({ key: 'task:1', hidden: true }).success).toBe(true);
    // Neither text nor hidden provided.
    expect(recordEntryChangeSchema.safeParse({ key: 'task:1' }).success).toBe(false);
    // Empty or whitespace-only text.
    expect(recordEntryChangeSchema.safeParse({ key: 'task:1', text: '   ' }).success).toBe(false);
    // Line breaks collapse into a single space via oneLine.
    expect(recordEntryChangeSchema.parse({ key: 'task:1', text: 'a\nb' }).text).toBe('a b');
    // Exceeds character limit.
    expect(
      recordEntryChangeSchema.safeParse({
        key: 'task:1',
        text: 'a'.repeat(recordLimits.line + 1),
      }).success,
    ).toBe(false);
    // Extra unknown fields are rejected.
    expect(
      recordEntryChangeSchema.safeParse({ key: 'task:1', hidden: false, memberId: 'other' })
        .success,
    ).toBe(false);
  });

  it('validates share changes strictly', () => {
    expect(recordShareChangeSchema.safeParse({ shared: true }).success).toBe(true);
    expect(recordShareChangeSchema.safeParse({ shared: false }).success).toBe(true);
    expect(recordShareChangeSchema.safeParse({ shared: 'yes' }).success).toBe(false);
    expect(recordShareChangeSchema.safeParse({ shared: true, extra: 1 }).success).toBe(false);
  });
});

describe('formatCvBullets and recordFilename', () => {
  it('groups visible entries in canonical order, formats dates in the chosen zone, and omits hidden lines', () => {
    const entries = [
      {
        kind: 'playbook' as const,
        text: 'Host a meetup',
        at: '2026-10-12T12:00:00Z',
        hidden: false,
      },
      {
        kind: 'task' as const,
        text: 'Secret hidden task',
        at: '2026-11-10T12:00:00Z',
        hidden: true,
      },
      {
        kind: 'task' as const,
        text: 'Built sponsor deck',
        at: '2026-12-11T12:00:00Z',
        hidden: false,
      },
      {
        kind: 'role' as const,
        text: 'Coordinator, Alpha',
        at: '2026-09-01T12:00:00Z',
        hidden: false,
      },
    ];
    expect(visibleRecordSections(entries).map((section) => section.kind)).toEqual([
      'task',
      'role',
      'playbook',
    ]);
    const bullets = formatCvBullets(
      { memberName: 'Carl Example', chapterName: 'Alpha', timeZone: 'Europe/Copenhagen', entries },
      sections,
    );
    expect(bullets).toBe(
      [
        'Carl Example — Nucleate Alpha',
        '',
        'Tasks finished',
        '• Built sponsor deck (11 Dec 2026)',
        '',
        'Roles held',
        '• Coordinator, Alpha (1 Sept 2026)',
        '',
        'Playbooks written',
        '• Host a meetup (12 Oct 2026)',
        '',
      ].join('\n'),
    );
    expect(bullets).not.toContain('Secret hidden task');
  });

  it('builds safe ASCII filenames for PDF and text exports', () => {
    expect(recordFilename('Søren Østergaard', 'Alpha DK', 'pdf')).toBe(
      's-ren-stergaard-alpha-dk-record.pdf',
    );
    expect(recordFilename('Carl Example', 'Gamma', 'txt')).toBe(
      'carl-example-gamma-cv-bullets.txt',
    );
    expect(recordFilename('!!!', '???', 'pdf')).toBe('record.pdf');
  });
});
