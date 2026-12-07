import {
  addDays,
  dateIn,
  firstInstantOfDate,
  startingSettings,
  startOfWeek,
  weekDays,
} from '@nucleate/shared';
import { focusGoalHours, type Week, type WeekDay } from '@nucleate/shared/focus';
import { and, eq, gte, isNotNull, lt } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { focusSessions, settings, weeklyGoals, xpLedger } from './schema';

// A member's own week (story 7.4). Every function here is handed the member who asks, by their id
// in this chapter, and reads and writes that member's rows alone: no address names a member, so
// nobody is told anybody else's goal, focus time or week, a lead included.

/** The member's weekly goal in hours: the one they set, or what every member starts with. */
const goalOf = (tx: Transaction, memberId: string): number =>
  tx
    .select({ hours: weeklyGoals.hours })
    .from(weeklyGoals)
    .where(eq(weeklyGoals.memberId, memberId))
    .get()?.hours ?? focusGoalHours.starts;

/**
 * A member's week and the week before, day by day. A week is the chapter's, as its weekly board
 * will count it (docs/GAMIFICATION.md): from the day its weeks start on, by its own clock, with
 * each day told as that calendar's date. A session counts on the day it started, once it is
 * recorded, in whole minutes, as a shared session is told to the chapter, so that the days add up
 * to what the feed says. A task is done on the day its approval credited the member, and XP
 * counts on the day of its award: the ledger is read for both, and nothing is invented beside it.
 */
export function weekFor(tx: Transaction, memberId: string, now: Date): Week {
  const { timeZone, weekStart } =
    tx
      .select({ timeZone: settings.timeZone, weekStart: settings.weekStart })
      .from(settings)
      .get() ?? startingSettings;
  const today = dateIn(now, timeZone);
  const first = startOfWeek(today, weekDays.indexOf(weekStart));
  const from = firstInstantOfDate(addDays(first, -7), timeZone);
  const until = firstInstantOfDate(addDays(first, 7), timeZone);
  const sessions = tx
    .select({ at: focusSessions.startedAt, seconds: focusSessions.workedSeconds })
    .from(focusSessions)
    .where(
      and(
        eq(focusSessions.memberId, memberId),
        isNotNull(focusSessions.endedAt),
        gte(focusSessions.startedAt, from),
        lt(focusSessions.startedAt, until),
      ),
    )
    .all();
  const awards = tx
    .select({ at: xpLedger.createdAt, xp: xpLedger.amount, kind: xpLedger.kind })
    .from(xpLedger)
    .where(
      and(
        eq(xpLedger.memberId, memberId),
        gte(xpLedger.createdAt, from),
        lt(xpLedger.createdAt, until),
      ),
    )
    .all();
  const on = <Row extends { at: Date }>(rows: Row[], date: string) =>
    rows.filter(({ at }) => dateIn(at, timeZone) === date);
  const sum = (numbers: number[]) => numbers.reduce((total, one) => total + one, 0);
  const days = (start: string): WeekDay[] =>
    Array.from({ length: 7 }, (_, day) => {
      const date = addDays(start, day);
      const awarded = on(awards, date);
      return {
        date,
        focusMinutes: sum(on(sessions, date).map(({ seconds }) => Math.floor((seconds ?? 0) / 60))),
        tasksDone: awarded.filter(({ kind }) => kind === 'task-approved').length,
        xp: sum(awarded.map(({ xp }) => xp)),
      };
    });
  return {
    memberId,
    goalHours: goalOf(tx, memberId),
    today,
    thisWeek: days(first),
    lastWeek: days(addDays(first, -7)),
  };
}

/** Sets the member's own weekly goal, and answers their week with it. */
export function setGoal(tx: Transaction, memberId: string, hours: number, now: Date): Week {
  tx.insert(weeklyGoals)
    .values({ memberId, hours })
    .onConflictDoUpdate({ target: weeklyGoals.memberId, set: { hours } })
    .run();
  return weekFor(tx, memberId, now);
}
