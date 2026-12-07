import { dayOfDate } from '@nucleate/shared';
import { focusWords } from '../text';

/**
 * The line over a week's table: the dates the week runs between, first day to last, as its
 * chapter's calendar keeps them, each with its year when that is not today's.
 */
export function weekDates(first: string, last: string, today: string): string {
  const said = (date: string) => dayOfDate(date, 'UTC', new Date(`${today}T12:00:00Z`));
  return focusWords.week.range(said(first), said(last));
}
