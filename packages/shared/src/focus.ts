import { shownMemberSchema, taskLimits } from './tasks';
import { idInChapterSchema, oneLine } from './teams';
import { z } from './zod';

/** The lengths a session is started with, in minutes (docs/GAMIFICATION.md). It can also have no limit. */
export const focusLengths = [25, 50, 90] as const;
export type FocusLength = (typeof focusLengths)[number];

/** A session left running is stopped when it has counted this much: four hours. */
export const focusStopMinutes = 240;

/**
 * What a session is on is one line, as long as a task's title at most: a task's title can be it.
 * What got done in it is one line too, a sentence's length.
 */
export const focusLimits = { label: taskLimits.title, done: 140 } as const;

/** A session that ends with less than this worked is not recorded (docs/GAMIFICATION.md). */
export const focusLeastMinutes = 5;

/**
 * Where a session stands. `complete`: its length has been counted, and only ending it is left.
 * `stopped`: it had no limit and counted four hours, so its member is asked how long they really
 * worked. Neither is kept: both follow from the session's times and the clock (`focusAt`).
 */
export const focusStates = ['running', 'paused', 'complete', 'stopped'] as const;
export type FocusState = (typeof focusStates)[number];

/** What a session keeps of its time, in milliseconds: its start, its pause now and its pauses before. */
export interface FocusTimes {
  startedAt: number;
  /** Since when it is paused, or null while it runs. */
  pausedAt: number | null;
  /** How long it stood paused before, all pauses together. */
  pausedMs: number;
  minutes: FocusLength | null;
}

const minute = 60_000;

/** The most a session counts, in milliseconds: its length, or four hours with no limit. */
export const focusMostMs = (minutes: FocusLength | null) => (minutes ?? focusStopMinutes) * minute;

/**
 * Where a session stands at a moment, and how long it has counted by then: the time since its
 * start without its pauses, and never more than its length, or four hours with no limit. A paused
 * session counts nothing, so it is not stopped however long it is left.
 */
export function focusAt(times: FocusTimes, now: number): { state: FocusState; ms: number } {
  const counted = Math.max(0, (times.pausedAt ?? now) - times.startedAt - times.pausedMs);
  const most = focusMostMs(times.minutes);
  if (counted >= most) return { state: times.minutes === null ? 'stopped' : 'complete', ms: most };
  return { state: times.pausedAt === null ? 'running' : 'paused', ms: counted };
}

/**
 * Where a session stands when time has passed since it was told: a running session has counted
 * that much more, up to the most it counts; any other stands as it was told. So a page shows the
 * same end the server will say, without asking it.
 */
export function focusAfter(
  told: { state: FocusState; ms: number; minutes: FocusLength | null },
  passedMs: number,
): { state: FocusState; ms: number } {
  if (told.state !== 'running') return { state: told.state, ms: told.ms };
  return focusAt(
    { startedAt: 0, pausedAt: null, pausedMs: 0, minutes: told.minutes },
    told.ms + Math.max(0, passedMs),
  );
}

const length = z.literal(focusLengths);

/**
 * What starting a session sends. The page makes the id, so that a start sent twice is one session.
 * The member says what they are working on, picks one of the tasks they hold, or both: with a task
 * and no words, the session is on the task's title. `shown` is who the form told them sees those
 * words while they work (story 7.3), their chapter or only they: a start under a sentence that is
 * no longer true is refused. A page that says nothing of it is told nothing wrong.
 */
export const startFocusSchema = z
  .strictObject({
    id: z.uuid(),
    label: oneLine(focusLimits.label).nullable(),
    taskId: idInChapterSchema.nullable(),
    minutes: length.nullable(),
    shown: z.boolean().optional(),
  })
  .refine(({ label, taskId }) => label !== null || taskId !== null);
export type StartFocus = z.infer<typeof startFocusSchema>;

/**
 * What a recorded session ends with (story 7.2): one line on what got done, and whether the
 * chapter's feed is told. A shared session shows the chapter that line, what the session was on
 * and how long it was worked; one that is not shared stays its member's own.
 */
export const focusRecordSchema = z.strictObject({
  done: oneLine(focusLimits.done),
  share: z.boolean(),
});

/**
 * What ending a session sends. A session that was stopped after four hours is ended with its
 * member's own answer, how long they really worked; any other keeps the time it counted. One
 * that was worked `focusLeastMinutes` or more is ended with its record; a shorter one with none,
 * since nothing of it is kept.
 */
export const endFocusSchema = z.strictObject({
  workedMinutes: z.int().min(0).max(focusStopMinutes).optional(),
  record: focusRecordSchema.optional(),
});
export type EndFocus = z.infer<typeof endFocusSchema>;

/** Whether a session that worked this long is recorded when it ends. */
export const isRecorded = (workedMs: number) => workedMs >= focusLeastMinutes * minute;

/**
 * What a member has said of a session that has not ended yet, as a page keeps it through a
 * reload: the line as far as it is written, and the choice to share once they have made one.
 */
export const recordDraftSchema = z.object({ done: z.string(), share: z.boolean().optional() });
export type RecordDraft = z.infer<typeof recordDraftSchema>;

export const focusSessionSchema = z.object({
  id: z.string(),
  /** What it is on, in the member's words or the title of their task. */
  label: z.string(),
  taskId: z.string().nullable(),
  minutes: length.nullable(),
  state: z.enum(focusStates),
  /** How long it had counted when the server answered, in milliseconds. */
  ms: z.int().min(0),
});
export type FocusSession = z.infer<typeof focusSessionSchema>;

/**
 * A member's own focus, which nobody else is told: the session they are in, if any, the tasks
 * they hold in progress, which a session can be started on, whether they shared the last session
 * they recorded, which is what the choice starts as for the next, and whether the others see them
 * among who is working now, as they chose it (story 7.3).
 */
export const focusSchema = z.object({
  memberId: z.string().min(1),
  session: focusSessionSchema.nullable(),
  tasks: z.array(z.object({ id: z.string(), title: z.string() })),
  share: z.boolean(),
  shown: z.boolean(),
});
export type Focus = z.infer<typeof focusSchema>;

/**
 * Who else in a member's chapter is working now (story 7.3): each as the other members see a
 * member, with what their session is on, by name. Nothing of anybody's time is in it, no start,
 * length, count or state, since a member's focus time is theirs alone. A member who chose not to
 * be shown is not in it, and neither is whoever asks.
 */
export const workingSchema = z.object({
  working: z.array(z.object({ member: shownMemberSchema, label: z.string() })),
});
export type Working = z.infer<typeof workingSchema>['working'];

/**
 * A member's weekly focus goal, in whole hours (story 7.4): theirs to set, two until they do
 * (docs/GAMIFICATION.md), and at most a full working week.
 */
export const focusGoalHours = { starts: 2, least: 1, most: 40 } as const;

/** What setting the goal sends. */
export const focusGoalSchema = z.strictObject({
  hours: z.int().min(focusGoalHours.least).max(focusGoalHours.most),
});

/**
 * One day of a member's week: the focus time of the sessions they recorded that started on it, in
 * whole minutes, each session counted as a session they share tells it; the tasks of theirs that
 * were approved on it; and the XP they were awarded on it, by the rules that are built.
 */
const weekDaySchema = z.object({
  date: z.iso.date(),
  focusMinutes: z.int().min(0),
  tasksDone: z.int().min(0),
  xp: z.int(),
});
export type WeekDay = z.infer<typeof weekDaySchema>;

/**
 * A member's own week, which nobody else is told (story 7.4): their goal, today as their chapter's
 * calendar has it, and the seven days of this week and of the week before, first day first. A week
 * is the chapter's: it starts on the day the chapter's weeks start, by the chapter's clock.
 */
export const weekSchema = z.object({
  memberId: z.string().min(1),
  goalHours: focusGoalSchema.shape.hours,
  today: z.iso.date(),
  thisWeek: z.array(weekDaySchema).length(7),
  lastWeek: z.array(weekDaySchema).length(7),
});
export type Week = z.infer<typeof weekSchema>;

/** What the local app's third time helper is told (story 7.1): how many minutes pass for the caller's own session. */
export const sessionMinutesPassSchema = z.object({ minutes: z.int().min(1).max(1440) });
