import { describe, expect, it } from 'vitest';
import {
  chapterHealthSchema,
  formatHealthCsv,
  formatHealthDuration,
  healthCsvCell,
  healthExportFilename,
  medianMinutes,
  type ChapterHealth,
} from './health';

const sampleHealth = (overrides: Partial<ChapterHealth> = {}): ChapterHealth => ({
  memberId: 'member-lead',
  chapterName: 'Alpha',
  asOfDate: '2026-12-11',
  timeZone: 'Europe/Copenhagen',
  weekStart: 'monday',
  activeMembers: { active: 3, total: 5, windowDays: 14 },
  tasksPerWeek: [
    { weekStart: '2026-12-07', weekEnd: '2026-12-13', opened: 4, done: 2 },
    { weekStart: '2026-11-30', weekEnd: '2026-12-06', opened: 1, done: 3 },
  ],
  timeToClaim: { medianMinutes: 1440, sampleSize: 3 },
  timeInReview: { medianMinutes: 90, sampleSize: 2 },
  onboarding: { completedMembers: 3, totalMembers: 5, completionPercent: 60, enabledSteps: 5 },
  events: {
    totalEvents: 1,
    totalSignups: 10,
    totalAttended: 8,
    attendancePercent: 80,
    recent: [
      {
        id: 'evt-1',
        title: 'Winter meetup',
        date: '2026-12-05',
        signups: 10,
        attended: 8,
        source: 'wrap-up',
      },
    ],
  },
  ...overrides,
});

describe('medianMinutes', () => {
  it('returns null for an empty list and computes rounded median for odd and even lists', () => {
    expect(medianMinutes([])).toBeNull();
    expect(medianMinutes([42])).toBe(42);
    expect(medianMinutes([120, 10, 60])).toBe(60);
    expect(medianMinutes([10, 20, 30, 100])).toBe(25);
    expect(medianMinutes([1, 2])).toBe(2);
  });
});

describe('formatHealthDuration', () => {
  it('formats minutes, hours and days cleanly', () => {
    expect(formatHealthDuration(0)).toBe('Under 1 min');
    expect(formatHealthDuration(45)).toBe('45 min');
    expect(formatHealthDuration(60)).toBe('1 hour');
    expect(formatHealthDuration(90)).toBe('1.5 hours');
    expect(formatHealthDuration(1440)).toBe('24 hours');
    expect(formatHealthDuration(2880)).toBe('2 days');
    expect(formatHealthDuration(3600)).toBe('2.5 days');
  });
});

describe('healthCsvCell', () => {
  it('neutralizes leading formula triggers and quotes special characters', () => {
    expect(healthCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(healthCsvCell('+cmd|calc')).toBe("'+cmd|calc");
    expect(healthCsvCell('-1+1')).toBe("'-1+1");
    expect(healthCsvCell('@evil')).toBe("'@evil");
    expect(healthCsvCell('\tleading-tab')).toBe("'\tleading-tab");
    expect(healthCsvCell('\rleading-cr')).toBe('"\'\rleading-cr"');
    expect(healthCsvCell('Alpha, "Beta"')).toBe('"Alpha, ""Beta"""');
    expect(healthCsvCell('=1+1,danger')).toBe('"\'=1+1,danger"');
    expect(healthCsvCell(null)).toBe('');
  });
});

describe('healthExportFilename', () => {
  it('sanitizes chapter slugs and preserves ISO dates', () => {
    expect(healthExportFilename('alpha', '2026-12-11')).toBe('alpha-health-2026-12-11.csv');
    expect(healthExportFilename('Alpha / DK!', '2026-12-11')).toBe(
      'alpha-dk-health-2026-12-11.csv',
    );
    expect(healthExportFilename('---', 'bad')).toBe('chapter-health-export.csv');
  });
});

describe('formatHealthCsv', () => {
  it('validates schema, includes all six metrics and counting rules, and neutralizes unsafe event titles', () => {
    const parsed = chapterHealthSchema.parse(
      sampleHealth({
        events: {
          totalEvents: 1,
          totalSignups: 4,
          totalAttended: 3,
          attendancePercent: 75,
          recent: [
            {
              id: 'evt-formula',
              title: '=HYPERLINK("http://evil.test","Click")',
              date: '2026-12-05',
              signups: 4,
              attended: 3,
              source: 'check-in',
            },
          ],
        },
      }),
    );

    const csv = formatHealthCsv(parsed);
    expect(csv.startsWith('Section,Metric,Period,Value,Details,How it is counted\r\n')).toBe(true);
    expect(csv).toContain('Active members (last 14 days)');
    expect(csv).toContain('3 of 5');
    expect(csv).toContain('24 hours');
    expect(csv).toContain('1.5 hours');
    expect(csv).toContain('60%');
    expect(csv).toContain('75%');
    expect(csv).toContain('2026-12-07 to 2026-12-13');
    // Formula-injection event title is prefixed with a single quote and properly RFC 4180 escaped.
    expect(csv).toContain('"\'=HYPERLINK(""http://evil.test"",""Click"")"');
    expect(csv).not.toContain('member-lead');
  });

  it('accepts walk-in attendance above 100% and formats zero-signup events and singular onboarding steps cleanly', () => {
    const walkIn = chapterHealthSchema.parse(
      sampleHealth({
        onboarding: {
          completedMembers: 2,
          totalMembers: 5,
          completionPercent: 40,
          enabledSteps: 1,
        },
        events: {
          totalEvents: 1,
          totalSignups: 4,
          totalAttended: 6,
          attendancePercent: 150,
          recent: [
            {
              id: 'evt-walkin',
              title: 'Open mixer',
              date: '2026-12-05',
              signups: 4,
              attended: 6,
              source: 'wrap-up',
            },
          ],
        },
      }),
    );
    const walkInCsv = formatHealthCsv(walkIn);
    expect(walkInCsv).toContain('150%');
    expect(walkInCsv).toContain('(1 enabled step)');

    const noSignups = chapterHealthSchema.parse(
      sampleHealth({
        onboarding: {
          completedMembers: 0,
          totalMembers: 5,
          completionPercent: null,
          enabledSteps: 0,
        },
        events: {
          totalEvents: 1,
          totalSignups: 0,
          totalAttended: 3,
          attendancePercent: null,
          recent: [
            {
              id: 'evt-dropin',
              title: 'Drop-in coffee',
              date: '2026-12-05',
              signups: 0,
              attended: 3,
              source: 'wrap-up',
            },
          ],
        },
      }),
    );
    const noSignupsCsv = formatHealthCsv(noSignups);
    expect(noSignupsCsv).toContain('No steps enabled');
    expect(noSignupsCsv).toContain('No sign-ups');
  });
});
