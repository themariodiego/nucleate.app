import { describe, expect, it } from 'vitest';
import {
  chapterContentExportSchema,
  chapterExportFilename,
  deleteAccountRefusedSchema,
  deleteAccountResultSchema,
  formerMemberName,
  memberExportFilename,
} from './privacy-data';

describe('privacy-data helpers and schemas', () => {
  it('uses "Former member" as the anonymised member display name', () => {
    expect(formerMemberName).toBe('Former member');
  });

  it('sanitizes chapter slugs into safe attachment filenames', () => {
    expect(memberExportFilename('alpha')).toBe('nucleate-alpha-my-data.json');
    expect(chapterExportFilename('alpha')).toBe('nucleate-alpha-chapter-export.json');
    expect(memberExportFilename('Nordic / Alpha_01')).toBe('nucleate-nordic-alpha-01-my-data.json');
    expect(chapterExportFilename('---')).toBe('nucleate-chapter-chapter-export.json');
  });

  it('validates account deletion responses and sole-lead refusal', () => {
    expect(deleteAccountRefusedSchema.parse({ refused: 'lastLead' })).toEqual({
      refused: 'lastLead',
    });
    expect(deleteAccountResultSchema.parse({ deleted: true, remainingChapters: 0 })).toEqual({
      deleted: true,
      remainingChapters: 0,
    });
    expect(
      deleteAccountResultSchema.safeParse({ deleted: true, remainingChapters: -1 }).success,
    ).toBe(false);
  });

  it('rejects private fields accidentally added to chapter content export', () => {
    const base = {
      version: 1 as const,
      exportedAt: '2026-12-12T12:00:00.000Z',
      chapter: {
        id: 'c1',
        slug: 'alpha',
        name: 'Alpha',
        settings: {
          name: 'Alpha',
          timeZone: 'Europe/Copenhagen',
          weekStart: 'monday',
          currency: 'DKK',
          budgetLimitMinor: null,
          accent: 'green',
          leaderboard: 'opt-in',
          xpSmall: 10,
          xpMedium: 25,
          xpLarge: 50,
        },
      },
      teams: [],
      members: [
        {
          id: 'm1',
          name: 'Greta Example',
          role: 'lead',
          status: 'active',
          joinedAt: '2026-11-01T00:00:00.000Z',
        },
      ],
      onboardingSteps: [],
      tasks: [],
      templates: [],
      playbooks: [],
      events: [],
      feed: [],
      fileLinks: [],
      opportunities: [],
      perks: [],
      seasons: [],
      history: [],
    };
    expect(chapterContentExportSchema.safeParse(base).success).toBe(true);
    expect(
      chapterContentExportSchema.safeParse({
        ...base,
        members: [{ ...base.members[0], email: 'greta@nucleate.test' }],
      }).success,
    ).toBe(false);
    expect(
      chapterContentExportSchema.safeParse({
        ...base,
        focusSessions: [],
      }).success,
    ).toBe(false);
  });
});
