import { boardStates, shownMemberSchema } from './tasks';
import { idInChapterSchema, oneLine } from './teams';
import { z } from './zod';

// Season goals (story 9.2, R20): each member sets up to three goals for the season, chooses per
// goal whether leads can see it (private by default), and links board tasks to their goals.

/** Bounds on a member's season goals: at most three goals per season, title one line, optional note. */
export const goalLimits = { maxPerSeason: 3, title: 120, note: 400 } as const;

const goalNoteSchema = z
  .string()
  .transform((value) => value.trim())
  .pipe(z.string().max(goalLimits.note));

/** What a member sends to create a goal: a client-generated UUID so retries create one goal. */
export const newGoalSchema = z.strictObject({
  id: z.uuid(),
  title: oneLine(goalLimits.title),
  note: goalNoteSchema.default(''),
  sharedWithLeads: z.boolean().default(false),
});
export type NewGoal = z.infer<typeof newGoalSchema>;

/** What a member sends to edit one of their goals: at least one field must be present. */
export const updateGoalSchema = z
  .strictObject({
    title: oneLine(goalLimits.title).optional(),
    note: goalNoteSchema.optional(),
    sharedWithLeads: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.title !== undefined || value.note !== undefined || value.sharedWithLeads !== undefined,
    { message: 'At least one goal field must be provided.' },
  );
export type UpdateGoal = z.infer<typeof updateGoalSchema>;

/** What a member sends to link an on-board task to one of their goals. */
export const linkGoalTaskSchema = z.strictObject({
  taskId: idInChapterSchema,
});
export type LinkGoalTask = z.infer<typeof linkGoalTaskSchema>;

/** A board task linked to a goal or available to link. */
export const goalTaskSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  state: z.enum(boardStates),
});
export type GoalTask = z.infer<typeof goalTaskSchema>;

/** One of the member's own goals, with its linked tasks. */
export const goalSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  note: z.string(),
  sharedWithLeads: z.boolean(),
  createdAt: z.iso.datetime(),
  tasks: z.array(goalTaskSchema),
});
export type Goal = z.infer<typeof goalSchema>;

/** Another active member's goal that they chose to share with leads. */
export const sharedGoalSchema = z.object({
  id: z.string().min(1),
  member: shownMemberSchema,
  title: z.string(),
  note: z.string(),
  createdAt: z.iso.datetime(),
  tasks: z.array(goalTaskSchema),
});
export type SharedGoal = z.infer<typeof sharedGoalSchema>;

/** The active season the goals belong to, or null when no season is running. */
export const goalSeasonSchema = z
  .object({
    id: z.string().min(1),
    name: z.string(),
    firstDay: z.string(),
    lastDay: z.string(),
  })
  .nullable();
export type GoalSeason = z.infer<typeof goalSeasonSchema>;

/** The Season goals screen payload, bound to the asking member. */
export const goalsSchema = z.object({
  memberId: z.string().min(1),
  timeZone: z.string().min(1),
  season: goalSeasonSchema,
  goals: z.array(goalSchema),
  availableTasks: z.array(goalTaskSchema),
  sharedGoals: z.array(sharedGoalSchema),
});
export type Goals = z.infer<typeof goalsSchema>;

/** Why a goal creation was refused (409): the season limit of three was reached, or the id already exists with other words. */
export const goalRefusedSchema = z.object({ refused: z.enum(['limit', 'changed']) });
export type GoalRefusal = z.infer<typeof goalRefusedSchema>['refused'];

/** Whether a member may add another goal in the current season. */
export const canAddGoal = (currentCount: number): boolean => currentCount < goalLimits.maxPerSeason;
