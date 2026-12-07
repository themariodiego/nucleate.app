import { dayWithoutYear } from '@nucleate/shared';
import { focusWords } from '../text';

/**
 * The line over a week's table: the dates the week runs between, first day to last, as its
 * chapter's calendar keeps them. Both are told alike and with no year, also where the week runs
 * across a year's end: the table's name says which week it is, this one or the last.
 */
export const weekDates = (first: string, last: string): string =>
  focusWords.week.range(dayWithoutYear(first), dayWithoutYear(last));
