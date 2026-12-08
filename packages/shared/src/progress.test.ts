import { expect, it } from 'vitest';
import { levelOf, streakOf } from './progress';

it('reads a level from all the XP a member holds, with the XP the next one starts at', () => {
  expect(levelOf(0)).toEqual({ level: 1, from: 0, next: 50 });
  expect(levelOf(49)).toEqual({ level: 1, from: 0, next: 50 });
  expect(levelOf(50)).toEqual({ level: 2, from: 50, next: 150 });
  expect(levelOf(150)).toEqual({ level: 3, from: 150, next: 300 });
  expect(levelOf(2999)).toEqual({ level: 9, from: 2300, next: 3000 });
});

it('has nothing after the top level', () => {
  expect(levelOf(3000)).toEqual({ level: 10, from: 3000, next: null });
  expect(levelOf(12_000)).toEqual({ level: 10, from: 3000, next: null });
});

it('reads a total under nought, as a lead’s correction can leave one, as the first level', () => {
  expect(levelOf(-1)).toEqual({ level: 1, from: 0, next: 50 });
  expect(levelOf(-500)).toEqual({ level: 1, from: 0, next: 50 });
});

const thisWeek = '2037-03-23';

it('counts the weeks in a row back from this one, where this one counts already', () => {
  const weeks = new Set(['2037-03-23', '2037-03-16', '2037-03-09', '2037-02-23']);
  expect(streakOf(weeks, thisWeek)).toEqual({ weeks: 3, thisWeek: true });
});

it('runs to last week while this week has nothing yet, since it is not missed before it ends', () => {
  const weeks = new Set(['2037-03-16', '2037-03-09']);
  expect(streakOf(weeks, thisWeek)).toEqual({ weeks: 2, thisWeek: false });
});

it('is nought once a whole week was missed, however long it ran before', () => {
  const weeks = new Set(['2037-03-09', '2037-03-02', '2037-02-23']);
  expect(streakOf(weeks, thisWeek)).toEqual({ weeks: 0, thisWeek: false });
  expect(streakOf(new Set(), thisWeek)).toEqual({ weeks: 0, thisWeek: false });
});

it('starts again from one with the week after the one that was missed', () => {
  const weeks = new Set(['2037-03-23', '2037-03-09', '2037-03-02']);
  expect(streakOf(weeks, thisWeek)).toEqual({ weeks: 1, thisWeek: true });
});

it('steps back a week of the calendar across the end of a month and a year', () => {
  const weeks = new Set(['2038-01-04', '2037-12-28', '2037-12-21']);
  expect(streakOf(weeks, '2038-01-04')).toEqual({ weeks: 3, thisWeek: true });
});
