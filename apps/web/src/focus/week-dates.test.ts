import { expect, it } from 'vitest';
import { weekDates } from './week-dates';

// The line over a week's table. Its two dates are told alike and with no year: the table's name
// says which week it is, this one or the last, so a year would only be there for one of the two
// when the week runs across a year's end.

it('says the dates a week runs between, first day to last', () => {
  expect(weekDates('2026-12-07', '2026-12-13', '2026-12-09')).toBe('Mon 7 Dec to Sun 13 Dec');
  expect(weekDates('2026-11-30', '2026-12-06', '2026-12-09')).toBe('Mon 30 Nov to Sun 6 Dec');
  // A week from Sunday, in a chapter whose weeks start then.
  expect(weekDates('2026-12-06', '2026-12-12', '2026-12-09')).toBe('Sun 6 Dec to Sat 12 Dec');
});

it.each([
  ['this week, before the year ends', '2026-12-30'],
  ['this week, on New Year’s Day', '2027-01-01'],
  ['last week, from the week after', '2027-01-05'],
])('says a week across a year’s end with no year on either date: %s', (_, today) => {
  expect(weekDates('2026-12-28', '2027-01-03', today)).toBe('Mon 28 Dec to Sun 3 Jan');
});

it('says a week of last year with no year either: it is last week, whatever the year', () => {
  expect(weekDates('2026-12-21', '2026-12-27', '2027-01-01')).toBe('Mon 21 Dec to Sun 27 Dec');
});
