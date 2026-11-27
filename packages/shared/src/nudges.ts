import { addDays } from './dates';

/**
 * The rules of the nudges (story 3.7), in one place for the chapter's store, which writes them, and
 * the task's page, which says what follows. A nudge about a due date goes out at the chapter's
 * morning, nine by its own clock, two days before the due date and on the day. A task in progress
 * that nothing has happened to for a week asks its holder whether they are still on it; without an
 * answer within three days it goes back to Open. A snooze puts every nudge about the task off for
 * a day, once for each time it is held.
 */
export const nudgeRules = {
  morningHour: 9,
  daysBeforeDue: 2,
  quietAfterDays: 7,
  answerWithinDays: 3,
  snoozeForHours: 24,
} as const;

const day = 24 * 60 * 60 * 1000;

/** The day of a due date's first nudge: two days before it, by the chapter's calendar. */
export const dueSoonDay = (due: string): string => addDays(due, -nudgeRules.daysBeforeDue);

/** When a quiet task's holder is asked whether they are still on it: a week after anything last happened to it. */
export const askAt = (lastActivity: Date): Date =>
  new Date(lastActivity.getTime() + nudgeRules.quietAfterDays * day);

/** When a task whose holder was asked goes back to Open without an answer: three days after the question. */
export const answerBy = (asked: Date): Date =>
  new Date(asked.getTime() + nudgeRules.answerWithinDays * day);

/** Until when a snooze puts the nudges about a task off: a day from the press. */
export const snoozedUntil = (now: Date): Date =>
  new Date(now.getTime() + nudgeRules.snoozeForHours * 60 * 60 * 1000);
