import { expect, it } from 'vitest';
import {
  endFocusSchema,
  focusAfter,
  focusAt,
  focusGoalHours,
  focusGoalSchema,
  focusLengths,
  focusMostMs,
  focusStopMinutes,
  isRecorded,
  startFocusSchema,
  type FocusTimes,
} from './focus';

const minute = 60_000;
const start = Date.UTC(2026, 11, 7, 9);
const id = '0b0e1c2a-6f0f-4c55-9d0e-3f7d2a1b4c5d';
const running = (minutes: FocusTimes['minutes']): FocusTimes => ({
  startedAt: start,
  pausedAt: null,
  pausedMs: 0,
  minutes,
});

it('offers 25, 50 and 90 minutes, and stops a session with no limit at four hours', () => {
  expect(focusLengths).toEqual([25, 50, 90]);
  expect(focusStopMinutes).toBe(240);
  expect(focusMostMs(50)).toBe(50 * minute);
  expect(focusMostMs(null)).toBe(240 * minute);
});

it.each([
  ['just started', running(25), 0, 'running', 0],
  ['a clock that is behind the start counts nothing', running(25), -5000, 'running', 0],
  ['running for ten minutes', running(50), 10 * minute, 'running', 10 * minute],
  ['a millisecond before its length', running(25), 25 * minute - 1, 'running', 25 * minute - 1],
  ['at its length it is complete', running(25), 25 * minute, 'complete', 25 * minute],
  ['left for a day, it counted its length', running(90), 1440 * minute, 'complete', 90 * minute],
  [
    'no limit, a millisecond before four hours',
    running(null),
    240 * minute - 1,
    'running',
    240 * minute - 1,
  ],
  ['no limit, at four hours it is stopped', running(null), 240 * minute, 'stopped', 240 * minute],
  ['no limit, left for a day', running(null), 1440 * minute, 'stopped', 240 * minute],
  [
    'paused after ten minutes, and left for a day',
    { ...running(null), pausedAt: start + 10 * minute },
    1440 * minute,
    'paused',
    10 * minute,
  ],
  [
    'resumed: twenty minutes of pauses are not counted',
    { ...running(50), pausedMs: 20 * minute },
    45 * minute,
    'running',
    25 * minute,
  ],
  [
    'pauses do not bring the length nearer',
    { ...running(25), pausedMs: 20 * minute },
    44 * minute,
    'running',
    24 * minute,
  ],
  [
    'paused again after an earlier pause',
    { ...running(50), pausedMs: 5 * minute, pausedAt: start + 30 * minute },
    300 * minute,
    'paused',
    25 * minute,
  ],
] as const)('%s', (_, times, after, state, ms) => {
  expect(focusAt(times, start + after)).toEqual({ state, ms });
});

it.each([
  ['a running session counts on', 'running', 50, 10 * minute, 5 * minute, 'running', 15 * minute],
  [
    'time that ran backwards counts nothing',
    'running',
    50,
    10 * minute,
    -500,
    'running',
    10 * minute,
  ],
  ['it reaches its length', 'running', 25, 24 * minute, minute, 'complete', 25 * minute],
  [
    'with no limit it reaches four hours',
    'running',
    null,
    239 * minute,
    5 * minute,
    'stopped',
    240 * minute,
  ],
  ['a paused session stands', 'paused', 50, 10 * minute, 600 * minute, 'paused', 10 * minute],
  ['a complete session stands', 'complete', 25, 25 * minute, minute, 'complete', 25 * minute],
  ['a stopped session stands', 'stopped', null, 240 * minute, minute, 'stopped', 240 * minute],
] as const)(
  'after time has passed on a page, %s',
  (_, state, minutes, ms, passed, then, counted) => {
    expect(focusAfter({ state, minutes, ms }, passed)).toEqual({ state: then, ms: counted });
  },
);

it('starts on words, on a task, or on both, and on nothing else', () => {
  const sent = { id, label: null, taskId: null, minutes: 25 };
  expect(startFocusSchema.safeParse(sent).success).toBe(false);
  expect(startFocusSchema.parse({ ...sent, label: '  Draft   the email ' }).label).toBe(
    'Draft the email',
  );
  expect(startFocusSchema.safeParse({ ...sent, label: '   ' }).success).toBe(false);
  expect(startFocusSchema.safeParse({ ...sent, label: 'x'.repeat(81) }).success).toBe(false);
  expect(startFocusSchema.safeParse({ ...sent, taskId: 'task-1' }).success).toBe(true);
  expect(startFocusSchema.safeParse({ ...sent, taskId: 'task-1', label: 'Call' }).success).toBe(
    true,
  );
});

it('takes with a start who the member was told sees their words, or nothing of it', () => {
  const sent = { id, label: 'Read', taskId: null, minutes: 25 };
  expect(startFocusSchema.parse({ ...sent, shown: false }).shown).toBe(false);
  expect(startFocusSchema.parse(sent)).not.toHaveProperty('shown');
  expect(startFocusSchema.safeParse({ ...sent, shown: 'no' }).success).toBe(false);
});

it('takes 25, 50, 90 or no limit as a length, and no other number or field', () => {
  const sent = { id, label: 'Read', taskId: null };
  for (const minutes of [25, 50, 90, null])
    expect(startFocusSchema.safeParse({ ...sent, minutes }).success, String(minutes)).toBe(true);
  for (const minutes of [0, 24, 240, 25.5, '25', undefined])
    expect(startFocusSchema.safeParse({ ...sent, minutes }).success, String(minutes)).toBe(false);
  expect(startFocusSchema.safeParse({ ...sent, minutes: 25, id: 'one' }).success).toBe(false);
  expect(startFocusSchema.safeParse({ ...sent, minutes: 25, memberId: 'm' }).success).toBe(false);
});

it('ends a recorded session with one line of at most 140 letters and the choice to share, both said', () => {
  const record = { done: '  Sent   the email ', share: false };
  expect(endFocusSchema.parse({ record }).record).toEqual({ done: 'Sent the email', share: false });
  expect(endFocusSchema.safeParse({ workedMinutes: 90, record }).success).toBe(true);
  for (const wrong of [
    { done: '   ', share: true },
    { done: 'x'.repeat(141), share: true },
    { done: 'Sent' },
    { share: true },
    { done: 'Sent', share: 'yes' },
    { done: 'Sent', share: true, memberId: 'm' },
  ])
    expect(endFocusSchema.safeParse({ record: wrong }).success, JSON.stringify(wrong)).toBe(false);
});

it('records a session from five minutes worked, and none shorter', () => {
  expect(isRecorded(5 * minute - 1)).toBe(false);
  expect(isRecorded(5 * minute)).toBe(true);
  expect(isRecorded(0)).toBe(false);
});

it('ends with nothing, or with whole minutes from none to four hours', () => {
  for (const sent of [{}, { workedMinutes: 0 }, { workedMinutes: 90 }, { workedMinutes: 240 }])
    expect(endFocusSchema.safeParse(sent).success, JSON.stringify(sent)).toBe(true);
  for (const sent of [
    { workedMinutes: -1 },
    { workedMinutes: 241 },
    { workedMinutes: 1.5 },
    { seconds: 1 },
  ])
    expect(endFocusSchema.safeParse(sent).success, JSON.stringify(sent)).toBe(false);
});

it('takes a weekly goal of whole hours from one to forty, and nothing else', () => {
  expect(focusGoalHours.starts).toBe(2);
  for (const hours of [1, 2, 40])
    expect(focusGoalSchema.safeParse({ hours }).success, String(hours)).toBe(true);
  for (const hours of [0, 41, 2.5, -1, '3', null, undefined])
    expect(focusGoalSchema.safeParse({ hours }).success, String(hours)).toBe(false);
  expect(focusGoalSchema.safeParse({ hours: 3, memberId: 'm' }).success).toBe(false);
});
