import { expect, it } from 'vitest';
import {
  focusXp,
  focusXpOf,
  xpCorrectionSchema,
  xpCursorSchema,
  xpHistorySchema,
} from './xp-history';

it('gives focus time one XP for each whole ten minutes of a day, and never more than six', () => {
  expect(focusXp).toEqual({ everyMinutes: 10, mostADay: 6 });
  expect([0, 5, 9, 10, 19, 20, 25, 50, 59].map(focusXpOf)).toEqual([0, 0, 0, 1, 1, 2, 2, 5, 5]);
  // One hour counts, and more adds nothing: four hours are six, as one hour is.
  expect([60, 61, 90, 240, 1440].map(focusXpOf)).toEqual([6, 6, 6, 6, 6]);
  expect(focusXpOf(-30)).toBe(0);
  // Finished work always counts for more: a full day of focus is under a small task's 10 XP.
  expect(focusXp.mostADay).toBeLessThan(10);
});

it('takes a correction of a whole number of XP that is not nought, up to 500 either way, with a reason of one line', () => {
  const read = (xp: unknown, reason: unknown = 'Counted twice') =>
    xpCorrectionSchema.safeParse({ xp, reason });
  for (const xp of [1, -1, 500, -500]) expect(read(xp).success, String(xp)).toBe(true);
  for (const xp of [0, 501, -501, 2.5, '5', null, undefined])
    expect(read(xp).success, String(xp)).toBe(false);
  // The reason is read as one line, and is never nothing.
  expect(read(5, '  Helped\n at the   stand ').data).toEqual({
    xp: 5,
    reason: 'Helped at the stand',
  });
  for (const reason of ['', '   ', 'x'.repeat(141), null])
    expect(read(5, reason).success).toBe(false);
  expect(xpCorrectionSchema.safeParse({ xp: 5 }).success).toBe(false);
  expect(read(5, 'x'.repeat(140)).success).toBe(true);
  // Nothing else is taken with it: not a member, and not who made it.
  expect(xpCorrectionSchema.safeParse({ xp: 5, reason: 'Why', byId: 'm1' }).success).toBe(false);
});

it('reads a history by its schema: a total, entries of every kind, and where the page before starts', () => {
  const entry = { id: 'x1', xp: 3, at: '2026-12-01T09:00:00.000Z' };
  const history = {
    memberId: 'm1',
    xp: -2,
    next: '1796115600000|12',
    entries: [
      { ...entry, kind: 'focus' },
      { ...entry, kind: 'onboarding', xp: 30 },
      { ...entry, kind: 'correction', xp: -40, by: 'Greta Example', reason: 'Counted twice' },
      { ...entry, kind: 'task-approved', task: { id: 't1', title: 'Book a room' } },
      { ...entry, kind: 'event-crew', event: { id: 'e1', title: 'Meetup' } },
    ],
  };
  expect(xpHistorySchema.parse(history)).toEqual(history);
  expect(xpHistorySchema.parse({ ...history, next: null }).next).toBeNull();
  // A correction is never read without who made it and why, and focus time names no task.
  const without = (entries: unknown[]) => xpHistorySchema.safeParse({ ...history, entries });
  expect(without([{ ...entry, kind: 'correction', by: 'Greta Example' }]).success).toBe(false);
  expect(without([{ ...entry, kind: 'correction', reason: 'Why' }]).success).toBe(false);
  expect(without([{ ...entry, kind: 'task-approved' }]).success).toBe(false);
  for (const cursor of ['', 'abc', '12', '12|x', '1|2|3', '12|3 OR 1=1'])
    expect(xpCursorSchema.safeParse(cursor).success, cursor).toBe(false);
});
