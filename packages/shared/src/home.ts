import { focusGoalSchema, focusSessionSchema, workingSchema } from './focus';
import { z } from './zod';

/** A task the signed-in member holds in progress, offered as a one-click choice on Home. */
export const homeTaskChoiceSchema = z.object({
  id: z.string(),
  title: z.string(),
});
export type HomeTaskChoice = z.infer<typeof homeTaskChoiceSchema>;

/** The earliest due held task, or else the earliest due open board task when none is held. */
export const homeNextDueTaskSchema = z.object({
  id: z.string(),
  title: z.string(),
  due: z.iso.date(),
  /** True when held in progress by the caller; false when open on the chapter board. */
  held: z.boolean(),
});
export type HomeNextDueTask = z.infer<typeof homeNextDueTaskSchema>;

/** The next upcoming published chapter event shown on Home. */
export const homeNextEventSchema = z.object({
  id: z.string(),
  title: z.string(),
  startsAt: z.iso.datetime(),
});
export type HomeNextEvent = z.infer<typeof homeNextEventSchema>;

/** Compact summary of the latest release shown as one dismissible What's new line on Home. */
export const homeReleaseSchema = z.object({
  version: z
    .string()
    .trim()
    .regex(/^[0-9]+\.[0-9]+\.[0-9]+$/),
  title: z.string().min(1),
  summary: z.string().min(1),
});
export type HomeRelease = z.infer<typeof homeReleaseSchema>;

/** The signed-in member's own weekly summary (strictly private to the caller). */
export const homeWeekSummarySchema = z.object({
  /** Net XP earned this week (may be negative after a lead correction). */
  xp: z.int(),
  focusMinutes: z.int().min(0),
  goalHours: focusGoalSchema.shape.hours,
  tasksDone: z.int().min(0),
});
export type HomeWeekSummary = z.infer<typeof homeWeekSummarySchema>;

/**
 * Member-scoped Home at-a-glance snapshot (`GET /api/c/:chapter/home`, story 4.3).
 * Focus session, held tasks, visibility setting and weekly figures belong solely to the caller.
 */
export const homeSnapshotSchema = z.object({
  memberId: z.string().min(1),
  session: focusSessionSchema.nullable(),
  heldTasks: z.array(homeTaskChoiceSchema),
  shown: z.boolean(),
  week: homeWeekSummarySchema,
  workingNow: workingSchema.shape.working,
  nextDueTask: homeNextDueTaskSchema.nullable(),
  nextEvent: homeNextEventSchema.nullable(),
  chapterTimeZone: z.string().min(1),
  latestRelease: homeReleaseSchema.nullable(),
});
export type HomeSnapshot = z.infer<typeof homeSnapshotSchema>;
