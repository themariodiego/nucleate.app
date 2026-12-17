import { expect, test } from 'vitest';
import { homeSnapshotSchema } from './home';

const baseSnapshot = {
  memberId: 'member-1',
  session: null,
  heldTasks: [{ id: 'task-1', title: 'Book a room' }],
  shown: true,
  week: { xp: 27, focusMinutes: 50, goalHours: 2, tasksDone: 1 },
  workingNow: [
    {
      member: { id: 'member-2', name: 'Carl Example', photo: null },
      label: 'Preparing slides',
    },
  ],
  nextDueTask: { id: 'task-1', title: 'Book a room', due: '2026-12-20', held: true },
  nextEvent: {
    id: 'event-1',
    title: 'Winter welcome evening',
    startsAt: '2026-12-22T18:00:00.000Z',
  },
  chapterTimeZone: 'Europe/Copenhagen',
  latestRelease: {
    version: '1.3.0',
    title: 'Updates without losing your place',
    summary: 'See what changed in each version.',
  },
};

test('parses a populated Home snapshot and allows negative weekly XP from lead corrections', () => {
  expect(homeSnapshotSchema.parse(baseSnapshot)).toEqual(baseSnapshot);
  const corrected = {
    ...baseSnapshot,
    week: { xp: -10, focusMinutes: 0, goalHours: 40, tasksDone: 0 },
  };
  expect(homeSnapshotSchema.parse(corrected).week.xp).toBe(-10);
});

test('parses an empty Home snapshot when nothing is active, due, or scheduled', () => {
  const empty = {
    memberId: 'member-1',
    session: null,
    heldTasks: [],
    shown: false,
    week: { xp: 0, focusMinutes: 0, goalHours: 2, tasksDone: 0 },
    workingNow: [],
    nextDueTask: null,
    nextEvent: null,
    chapterTimeZone: 'UTC',
    latestRelease: null,
  };
  expect(homeSnapshotSchema.parse(empty)).toEqual(empty);
});

test('rejects invalid focus minutes, goal hours, or due date format', () => {
  expect(
    homeSnapshotSchema.safeParse({
      ...baseSnapshot,
      week: { ...baseSnapshot.week, focusMinutes: -1 },
    }).success,
  ).toBe(false);
  expect(
    homeSnapshotSchema.safeParse({
      ...baseSnapshot,
      week: { ...baseSnapshot.week, goalHours: 0 },
    }).success,
  ).toBe(false);
  expect(
    homeSnapshotSchema.safeParse({
      ...baseSnapshot,
      nextDueTask: { id: 'task-1', title: 'Book a room', due: 'not-a-date', held: true },
    }).success,
  ).toBe(false);
});
