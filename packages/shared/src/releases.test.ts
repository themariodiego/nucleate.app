import { describe, expect, it } from 'vitest';
import {
  findRelease,
  formatReleaseEmail,
  releaseEmailPreviewSchema,
  releaseNoteSchema,
  releasePreferenceChangeSchema,
  releases,
  sendReleaseEmailSchema,
} from './releases';

describe('releases catalog and schemas', () => {
  it('lists releases newest first in plain English without internal IDs or jargon', () => {
    expect(releases.length).toBeGreaterThanOrEqual(3);
    const dates = releases.map((r) => r.publishedAt);
    expect(dates).toEqual([...dates].sort().reverse());

    for (const release of releases) {
      expect(releaseNoteSchema.parse(release)).toEqual(release);
      const combined = [release.title, release.summary, ...release.changes].join(' ');
      expect(combined).not.toMatch(/\b(NA-\d+|PR\s*#?\d+|Durable Object|D1|OAuth|MCP|PWA|SW)\b/i);
    }
  });

  it('finds known releases and returns undefined for unknown versions', () => {
    expect(findRelease('1.3.0')?.title).toBe('Updates without losing your place');
    expect(findRelease('99.0.0')).toBeUndefined();
    expect(findRelease('')).toBeUndefined();
  });

  it('formats plain-English release email preview with subject, summary, sections, and bodyText', () => {
    const latest = releases[0];
    if (!latest) throw new Error('Expected at least one release');
    const formatted = formatReleaseEmail(latest, 'Alpha');

    expect(formatted.subject).toContain(latest.version);
    expect(formatted.subject).toContain(latest.title);
    expect(formatted.summary).toContain('Alpha');
    expect(formatted.sections).toEqual([{ heading: latest.title, lines: [...latest.changes] }]);
    expect(formatted.bodyText).toContain(latest.summary);
    for (const change of latest.changes) {
      expect(formatted.bodyText).toContain(`• ${change}`);
    }
  });

  it('enforces strict request schemas and previewed confirmation', () => {
    expect(releasePreferenceChangeSchema.safeParse({ optedIn: true }).success).toBe(true);
    expect(releasePreferenceChangeSchema.safeParse({ optedIn: false }).success).toBe(true);
    expect(releasePreferenceChangeSchema.safeParse({ optedIn: 'yes' }).success).toBe(false);
    expect(releasePreferenceChangeSchema.safeParse({ optedIn: true, extra: 1 }).success).toBe(
      false,
    );

    expect(sendReleaseEmailSchema.safeParse({ previewed: true }).success).toBe(true);
    expect(sendReleaseEmailSchema.safeParse({ previewed: false }).success).toBe(false);
    expect(sendReleaseEmailSchema.safeParse({}).success).toBe(false);
    expect(sendReleaseEmailSchema.safeParse({ previewed: true, to: 'a@b.c' }).success).toBe(false);

    expect(
      releaseEmailPreviewSchema.safeParse({
        version: '1.3.0',
        subject: 'What’s new',
        summary: 'Summary.',
        sections: [{ heading: 'Title', lines: ['Change one.'] }],
        bodyText: 'Title\n\nSummary.',
        recipientCount: 2,
        alreadySent: null,
      }).success,
    ).toBe(true);
  });
});
