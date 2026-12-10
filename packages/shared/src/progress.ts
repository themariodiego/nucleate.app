import { addDays } from './dates';
import { z } from './zod';

// A member's own progress (story 8.3; docs/GAMIFICATION.md, "Levels, streaks and milestones"):
// their level, their weekly streak and their milestones. It loads with its screen: values come
// from `@nucleate/shared/progress`.

/** The XP each level starts at: level 1 at nought, level 10, the top, at 3000. */
export const levelsFrom = [0, 50, 150, 300, 500, 800, 1200, 1700, 2300, 3000] as const;

/**
 * A level from all the XP a member holds: the highest whose start it has reached, and the XP the
 * next one starts at, `null` at the top. A lead's correction can take a total under nought
 * (question Q111): that is level 1 still, the first level, with the whole way to the next ahead.
 */
export function levelOf(xp: number): { level: number; from: number; next: number | null } {
  const level = Math.max(1, levelsFrom.filter((from) => xp >= from).length);
  return { level, from: levelsFrom[level - 1] ?? 0, next: levelsFrom[level] ?? null };
}

/** A focus session counts towards a streak from this many minutes worked (docs/GAMIFICATION.md). */
export const streakSessionMinutes = 25;

/**
 * A streak, from the first dates of the weeks a member did something that counts: how many weeks
 * in a row, back from this one, and whether this one counts already. A week that has not ended is
 * not missed yet, so a streak runs to last week until this week counts too; a week missed before
 * that sets it to nought, and nothing more is said of it.
 */
export function streakOf(weeks: ReadonlySet<string>, thisWeek: string) {
  const counts = weeks.has(thisWeek);
  let week = counts ? thisWeek : addDays(thisWeek, -7);
  let inARow = 0;
  for (; weeks.has(week); week = addDays(week, -7)) inARow += 1;
  return { weeks: inARow, thisWeek: counts };
}

/** How many finished tasks the tenth milestone asks for. */
export const tasksForMilestone = 10;

/** The milestones, in the order a member reads them: a small fixed set (docs/GAMIFICATION.md). */
export const milestones = [
  'first-task',
  'first-event',
  'onboarding',
  'ten-tasks',
  'first-playbook',
] as const;
export type Milestone = (typeof milestones)[number];

/**
 * What a member is told of their own progress, and nobody else: all the XP they hold, how many of
 * their tasks were approved, their streak and the milestones they have earned.
 */
export const progressSchema = z.object({
  memberId: z.string().min(1),
  xp: z.int(),
  tasks: z.int().min(0),
  streak: z.object({ weeks: z.int().min(0), thisWeek: z.boolean() }),
  milestones: z.array(z.enum(milestones)),
});
export type Progress = z.infer<typeof progressSchema>;
