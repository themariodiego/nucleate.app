import { describe, expect, it } from 'vitest';
import {
  bucketWeeklyTasks,
  buildWeekWindows,
  computeTimeInReview,
  computeTimeToClaim,
  summarizeEventAttendance,
} from './health-calc';

const hour = 3_600_000;
const minute = 60_000;

describe('buildWeekWindows & bucketWeeklyTasks', () => {
  it('buckets published and approved tasks into four chapter weeks newest first', () => {
    const now = new Date('2026-12-11T12:00:00Z'); // Friday in week starting Mon 2026-12-07
    const windows = buildWeekWindows(now, 'UTC', 'monday');
    expect(windows.map(({ weekStart, weekEnd }) => [weekStart, weekEnd])).toEqual([
      ['2026-12-07', '2026-12-13'],
      ['2026-11-30', '2026-12-06'],
      ['2026-11-23', '2026-11-29'],
      ['2026-11-16', '2026-11-22'],
    ]);

    const published = [
      Date.parse('2026-12-07T00:00:00Z'),
      Date.parse('2026-12-11T10:00:00Z'),
      Date.parse('2026-12-01T15:00:00Z'),
      Date.parse('2026-11-15T23:59:59Z'), // outside 4-week window
    ];
    const approved = [Date.parse('2026-12-09T09:00:00Z'), Date.parse('2026-11-18T12:00:00Z')];
    expect(bucketWeeklyTasks(windows, published, approved)).toEqual([
      { weekStart: '2026-12-07', weekEnd: '2026-12-13', opened: 2, done: 1 },
      { weekStart: '2026-11-30', weekEnd: '2026-12-06', opened: 1, done: 0 },
      { weekStart: '2026-11-23', weekEnd: '2026-11-29', opened: 0, done: 0 },
      { weekStart: '2026-11-16', weekEnd: '2026-11-22', opened: 0, done: 1 },
    ]);
  });
});

describe('computeTimeToClaim', () => {
  it('uses earliest claim/assignment per task and returns null when none are claimed', () => {
    expect(computeTimeToClaim([], [])).toEqual({ medianMinutes: null, sampleSize: 0 });
    const base = Date.parse('2026-12-01T10:00:00Z');
    const published = [
      { id: 't1', publishedAt: base },
      { id: 't2', publishedAt: base },
      { id: 't3', publishedAt: base },
      { id: 't4', publishedAt: base }, // unclaimed
    ];
    const events = [
      { taskId: 't1', at: base + 2 * hour },
      { taskId: 't1', at: base + 10 * hour }, // later re-claim ignored
      { taskId: 't2', at: base + 6 * hour },
      { taskId: 't3', at: base + 24 * hour },
    ];
    expect(computeTimeToClaim(published, events)).toEqual({
      medianMinutes: 360,
      sampleSize: 3,
    });
  });
});

describe('computeTimeInReview', () => {
  it('measures each completed review cycle including send-backs and ignores pending submissions', () => {
    expect(computeTimeInReview([])).toEqual({ medianMinutes: null, sampleSize: 0 });
    const base = Date.parse('2026-12-01T10:00:00Z');
    const events = [
      // First review cycle: 30 min -> sent-back
      { taskId: 't1', kind: 'submitted' as const, at: base },
      { taskId: 't1', kind: 'sent-back' as const, at: base + 30 * minute },
      // Second review cycle on same task: 90 min -> approved
      { taskId: 't1', kind: 'submitted' as const, at: base + 2 * hour },
      { taskId: 't1', kind: 'approved' as const, at: base + 2 * hour + 90 * minute },
      // Still waiting in review -> ignored
      { taskId: 't2', kind: 'submitted' as const, at: base + 3 * hour },
    ];
    expect(computeTimeInReview(events)).toEqual({
      medianMinutes: 60,
      sampleSize: 2,
    });
  });
});

describe('summarizeEventAttendance', () => {
  it('prefers wrap-up attendance over check-ins and omits untracked zero-signup events', () => {
    const pastEvents = [
      { id: 'e1', title: 'Wrapped meetup', date: '2026-12-05' },
      { id: 'e2', title: 'Door check-in talk', date: '2026-12-02' },
      { id: 'e3', title: 'Untracked social', date: '2026-11-28' },
    ];
    const signups = new Map([
      ['e1', 10],
      ['e2', 4],
    ]);
    const wraps = new Map([['e1', 8]]);
    const checkIns = new Map([
      ['e1', 5],
      ['e2', 3],
    ]);
    expect(summarizeEventAttendance(pastEvents, signups, wraps, checkIns)).toEqual({
      totalEvents: 2,
      totalSignups: 14,
      totalAttended: 11,
      attendancePercent: 79,
      recent: [
        {
          id: 'e1',
          title: 'Wrapped meetup',
          date: '2026-12-05',
          signups: 10,
          attended: 8,
          source: 'wrap-up',
        },
        {
          id: 'e2',
          title: 'Door check-in talk',
          date: '2026-12-02',
          signups: 4,
          attended: 3,
          source: 'check-in',
        },
      ],
    });
  });

  it('allows walk-in attendance above 100% and returns null percent when signups are zero', () => {
    const pastEvents = [{ id: 'e1', title: 'Walk-in mixer', date: '2026-12-05' }];
    const withWalkIns = summarizeEventAttendance(
      pastEvents,
      new Map([['e1', 4]]),
      new Map([['e1', 6]]),
      new Map(),
    );
    expect(withWalkIns).toMatchObject({
      totalEvents: 1,
      totalSignups: 4,
      totalAttended: 6,
      attendancePercent: 150,
    });

    const dropInOnly = summarizeEventAttendance(
      pastEvents,
      new Map(),
      new Map([['e1', 3]]),
      new Map(),
    );
    expect(dropInOnly).toMatchObject({
      totalEvents: 1,
      totalSignups: 0,
      totalAttended: 3,
      attendancePercent: null,
    });
  });
});
