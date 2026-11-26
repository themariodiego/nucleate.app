import { expect, it } from 'vitest';
import {
  boardFilterSchema,
  boardStates,
  canBecome,
  isOffBoard,
  isOnBoard,
  newTaskSchema,
  noFilter,
  passesFilter,
  taskChangeSchema,
  taskLimits,
  taskStates,
  type NewTask,
  type Task,
} from './tasks';

const clear: NewTask = {
  title: 'Book a room',
  why: 'Without a room there is no meetup.',
  done: 'A room for 40 is booked.',
  teamId: null,
  size: 'medium',
  due: '2027-03-12',
  playbookId: null,
  state: 'open',
};

it('moves a task as the table says, and by no move that nothing can ask for', () => {
  const allowed = taskStates.flatMap((from) =>
    taskStates.filter((to) => canBecome(from, to)).map((to) => `${from} → ${to}`),
  );
  expect(allowed).toEqual([
    // A suggestion is published or decided against. No change can ask for it to stay a
    // suggestion (`taskChangeSchema`), so the table has no such move.
    'suggested → open',
    'suggested → declined',
    // A draft is saved again, which Save draft on a kept draft asks for, or published.
    'draft → draft',
    'draft → open',
    // A decision against a suggestion can be taken back by publishing it; deciding against it a
    // second time changes nothing and answers as the first time did.
    'declined → open',
    'declined → declined',
    // A published task is written by nothing here: not again, and not back to a draft.
  ]);
});

it('writes only a task that is not on the board: that is asked before the table of moves', () => {
  expect(taskStates.filter(isOffBoard)).toEqual(['suggested', 'draft', 'declined']);
  // From a state on the board nothing is allowed, whatever a later story adds to the table:
  // not another state, and not the same one again, which would write the task over.
  for (const from of taskStates.filter((state) => !isOffBoard(state))) {
    for (const to of taskStates) expect(canBecome(from, to), `${from} → ${to}`).toBe(false);
  }
});

it('publishes no task that does not say what done looks like, and keeps a draft or a suggestion without it', () => {
  for (const done of ['', '   ', '\n\t ']) {
    const published = newTaskSchema.safeParse({ ...clear, done });
    expect(published.success, JSON.stringify(done)).toBe(false);
    // The refusal names the field, so that a page can say it under it.
    expect(published.error?.issues.map(({ path }) => path.join('.'))).toEqual(['done']);
    expect(taskChangeSchema.safeParse({ ...clear, done }).success).toBe(false);
    expect(newTaskSchema.safeParse({ ...clear, done, state: 'draft' }).success).toBe(true);
    expect(newTaskSchema.safeParse({ ...clear, done, state: 'suggested' }).success).toBe(true);
    expect(taskChangeSchema.safeParse({ ...clear, done, state: 'draft' }).success).toBe(true);
  }
  expect(newTaskSchema.parse({ ...clear, done: '  Booked.\nPaid. ' }).done).toBe('Booked.\nPaid.');
});

it('publishes no task that does not say why it matters either (answer A32), and names every field that is missing', () => {
  const missing = (task: object) =>
    newTaskSchema.safeParse(task).error?.issues.map(({ path }) => path.join('.'));
  for (const why of ['', '   ', '\n\t ']) {
    expect(missing({ ...clear, why }), JSON.stringify(why)).toEqual(['why']);
    expect(taskChangeSchema.safeParse({ ...clear, why }).success).toBe(false);
    expect(newTaskSchema.safeParse({ ...clear, why, state: 'draft' }).success).toBe(true);
    expect(newTaskSchema.safeParse({ ...clear, why, state: 'suggested' }).success).toBe(true);
    expect(taskChangeSchema.safeParse({ ...clear, why, state: 'draft' }).success).toBe(true);
  }
  // Both at once, so that a page can say each under its own field.
  expect(missing({ ...clear, why: '', done: ' ' })).toEqual(['why', 'done']);
  expect(missing(clear)).toBeUndefined();
});

it('takes a title of one plain line, never spaces alone, and texts up to their length', () => {
  expect(newTaskSchema.parse({ ...clear, title: '  Book \n a   room ' }).title).toBe('Book a room');
  for (const title of ['', '  ', 5, 'a'.repeat(taskLimits.title + 1)]) {
    expect(newTaskSchema.safeParse({ ...clear, title, state: 'draft' }).success).toBe(false);
  }
  const longest = 'a'.repeat(taskLimits.text);
  expect(newTaskSchema.safeParse({ ...clear, why: longest, done: longest }).success).toBe(true);
  expect(newTaskSchema.safeParse({ ...clear, why: `${longest}a` }).success).toBe(false);
  expect(newTaskSchema.safeParse({ ...clear, done: `${longest}a` }).success).toBe(false);
});

it('takes a size of the three, a due date that is a day of a calendar, and nothing else for either', () => {
  for (const size of ['small', 'medium', 'large']) {
    expect(newTaskSchema.safeParse({ ...clear, size }).success, size).toBe(true);
  }
  expect(newTaskSchema.safeParse({ ...clear, size: 'huge' }).success).toBe(false);
  expect(newTaskSchema.safeParse({ ...clear, due: null }).success).toBe(true);
  for (const due of ['2027-02-30', '12 March', '2027-3-12', '2027-03-12T10:00:00Z', '']) {
    expect(newTaskSchema.safeParse({ ...clear, due }).success, due).toBe(false);
  }
});

it('lets a new task stand only where one starts, and a change only keep, publish or decline', () => {
  expect(newTaskSchema.safeParse({ ...clear, state: 'declined' }).success).toBe(false);
  expect(taskChangeSchema.safeParse({ ...clear, state: 'suggested' }).success).toBe(false);
  expect(taskChangeSchema.parse({ state: 'declined' })).toEqual({ state: 'declined' });
  // A decision against says nothing else: what the suggestion says stays as its member wrote it.
  expect(taskChangeSchema.safeParse({ ...clear, state: 'declined' }).success).toBe(false);
  expect(taskChangeSchema.safeParse({}).success).toBe(false);
});

it('has the four columns of the board in their order, and every other state off it', () => {
  expect(boardStates).toEqual(['open', 'in progress', 'in review', 'done']);
  expect(taskStates.filter(isOnBoard)).toEqual([...boardStates]);
  expect(taskStates.filter(isOffBoard)).toEqual(['suggested', 'draft', 'declined']);
  // A task is on the board or off it, never both or neither.
  for (const state of taskStates) expect(isOnBoard(state)).toBe(!isOffBoard(state));
});

it('shows a task under a filter by its team, its size and whether it is the reader’s own, each alone and together', () => {
  const task: Task = { ...clear, id: 't', example: false, suggestedBy: null, yours: false };
  const events = { ...task, teamId: 'events', size: 'small' as const, yours: true };
  expect(passesFilter(task, noFilter)).toBe(true);
  expect(passesFilter(task, { ...noFilter, team: 'events' })).toBe(false);
  expect(passesFilter(events, { ...noFilter, team: 'events' })).toBe(true);
  expect(passesFilter(task, { ...noFilter, size: 'small' })).toBe(false);
  expect(passesFilter(events, { ...noFilter, size: 'small' })).toBe(true);
  // "Mine" is what the reader suggested, until a task can be held (story 3.3).
  expect(passesFilter(task, { ...noFilter, mine: true })).toBe(false);
  expect(passesFilter(events, { ...noFilter, mine: true })).toBe(true);
  expect(passesFilter(events, { team: 'events', size: 'small', mine: true })).toBe(true);
  expect(passesFilter(events, { team: 'events', size: 'large', mine: true })).toBe(false);
});

it('reads a kept filter back by its schema, and refuses one that is not a filter', () => {
  expect(boardFilterSchema.parse({ team: 'events', size: 'small', mine: true })).toEqual({
    team: 'events',
    size: 'small',
    mine: true,
  });
  expect(boardFilterSchema.parse(noFilter)).toEqual(noFilter);
  for (const kept of [{}, { team: 'events' }, { ...noFilter, size: 'huge' }, 'mine', null]) {
    expect(boardFilterSchema.safeParse(kept).success, JSON.stringify(kept)).toBe(false);
  }
});

it('lets no write put a task into a column of the board but Open: in progress, in review and done are reached by no write yet', () => {
  for (const state of ['in progress', 'in review', 'done']) {
    expect(newTaskSchema.safeParse({ ...clear, state }).success, state).toBe(false);
    expect(taskChangeSchema.safeParse({ ...clear, state }).success, state).toBe(false);
  }
});
