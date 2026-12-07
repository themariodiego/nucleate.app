import { taskLimits } from './tasks';
import { idInChapterSchema, oneLine } from './teams';
import { z } from './zod';

/** The lengths a session is started with, in minutes (docs/GAMIFICATION.md). It can also have no limit. */
export const focusLengths = [25, 50, 90] as const;
export type FocusLength = (typeof focusLengths)[number];

/** A session left running is stopped when it has counted this much: four hours. */
export const focusStopMinutes = 240;

/** What a session is on is one line, as long as a task's title at most: a task's title can be it. */
export const focusLimits = { label: taskLimits.title } as const;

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
 * and no words, the session is on the task's title.
 */
export const startFocusSchema = z
  .strictObject({
    id: z.uuid(),
    label: oneLine(focusLimits.label).nullable(),
    taskId: idInChapterSchema.nullable(),
    minutes: length.nullable(),
  })
  .refine(({ label, taskId }) => label !== null || taskId !== null);
export type StartFocus = z.infer<typeof startFocusSchema>;

/**
 * What ending a session sends. A session that was stopped after four hours is ended with its
 * member's own answer, how long they really worked; any other is ended with nothing, and keeps
 * the time it counted.
 */
export const endFocusSchema = z.strictObject({
  workedMinutes: z.int().min(0).max(focusStopMinutes).optional(),
});
export type EndFocus = z.infer<typeof endFocusSchema>;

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
 * A member's own focus, which nobody else is told: the session they are in, if any, and the tasks
 * they hold in progress, which a session can be started on.
 */
export const focusSchema = z.object({
  memberId: z.string().min(1),
  session: focusSessionSchema.nullable(),
  tasks: z.array(z.object({ id: z.string(), title: z.string() })),
});
export type Focus = z.infer<typeof focusSchema>;

/** What the local app's third time helper is told (story 7.1): how many minutes pass for the caller's own session. */
export const sessionMinutesPassSchema = z.object({ minutes: z.int().min(1).max(1440) });
