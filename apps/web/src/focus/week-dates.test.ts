import { expect, it } from 'vitest';
import { weekDates } from './week-dates';

// The line over a week's table. Its two dates are told alike and with no year: the table's name
// says which week it is, this one or the last, so a year would only be there for one of the two
// when the week runs across a year's end.

it('says the dates a week runs between, first day to last', () => {
  expect(weekDates('2026-12-07', '2026-12-13')).toBe('Mon 7 Dec to Sun 13 Dec');
  expect(weekDates('2026-11-30', '2026-12-06')).toBe('Mon 30 Nov to Sun 6 Dec');
  // A week from Sunday, in a chapter whose weeks start then.
  expect(weekDates('2026-12-06', '2026-12-12')).toBe('Sun 6 Dec to Sat 12 Dec');
});

it('says a week across a year’s end with no year on either date, and a week of last year the same', () => {
  // As this week before and after New Year, and as last week from the week after: one line.
  expect(weekDates('2026-12-28', '2027-01-03')).toBe('Mon 28 Dec to Sun 3 Jan');
  expect(weekDates('2026-12-21', '2026-12-27')).toBe('Mon 21 Dec to Sun 27 Dec');
});
