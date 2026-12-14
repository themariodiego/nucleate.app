import { expect, it } from 'vitest';
import {
  assignSchema,
  boardFilterSchema,
  boardStates,
  canBecome,
  canBeWritten,
  giveBackSchema,
  heldStates,
  isHeld,
  isOffBoard,
  isOnBoard,
  mostHeld,
  newTaskSchema,
  newTemplateSchema,
  noFilter,
  notificationSchema,
  passesFilter,
  reviewerOf,
  sendBackSchema,
  submitSchema,
  taskChangeSchema,
  taskMoves,
  taskLimits,
  taskRefusedSchema,
  taskStates,
  templateOf,
  templateRefusedSchema,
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
    // An open task is claimed or assigned (story 3.3), and one in progress is given back or handed
    // in for review (story 3.4). None is written again where it stands: a second claim is refused,
    // not repeated.
    'open → in progress',
    'in progress → open',
    'in progress → in review',
    // Reviewed (story 3.5): approved, or sent back to its holder. Nothing moves a task that is done.
    'in review → in progress',
    'in review → done',
    // A decision against a suggestion can be taken back by publishing it; deciding against it a
    // second time changes nothing and answers as the first time did.
    'declined → open',
    'declined → declined',
  ]);
});

it('writes what a task says only while it is not on the board: that is asked before the table of moves', () => {
  expect(taskStates.filter(isOffBoard)).toEqual(['suggested', 'draft', 'declined']);
  // From a state on the board no words are written, though the table lets the task move: a change
  // sent as "open" to a task somebody holds would otherwise write it over.
  for (const from of taskStates.filter((state) => !isOffBoard(state))) {
    for (const to of taskStates) expect(canBeWritten(from, to), `${from} → ${to}`).toBe(false);
  }
  expect(canBecome('in progress', 'open')).toBe(true);
  // Off the board, the words go with the move, as the table has it.
  expect(canBeWritten('draft', 'open')).toBe(true);
  expect(canBeWritten('suggested', 'draft')).toBe(false);
});

it('takes a reason of one short line for giving a task back, and a member for assigning one', () => {
  expect(giveBackSchema.parse({ reason: '  No time \n this week. ' })).toEqual({
    reason: 'No time this week.',
  });
  for (const reason of ['', '   ', 7, 'a'.repeat(taskLimits.reason + 1)]) {
    expect(giveBackSchema.safeParse({ reason }).success, JSON.stringify(reason)).toBe(false);
  }
  expect(assignSchema.parse({ member: 'm1' })).toEqual({ member: 'm1' });
  // Taking a task from its holder says why (answer A36): the reason is read like the other.
  expect(assignSchema.parse({ member: 'm1', reason: ' Away \n this week. ' })).toEqual({
    member: 'm1',
    reason: 'Away this week.',
  });
  for (const member of ['', null, 5]) {
    expect(assignSchema.safeParse({ member }).success, JSON.stringify(member)).toBe(false);
  }
  expect(assignSchema.safeParse({ member: 'm1', reason: '' }).success).toBe(false);
  expect(mostHeld).toBe(3);
});

it('takes a comment of a few lines for sending work back (story 3.5), kept as written, and never none', () => {
  expect(sendBackSchema.parse({ comment: ' Add the photos.\nSay how many came. ' })).toEqual({
    comment: 'Add the photos.\nSay how many came.',
  });
  for (const comment of ['', '   ', 7, 'a'.repeat(taskLimits.text + 1)]) {
    expect(sendBackSchema.safeParse({ comment }).success, JSON.stringify(comment)).toBe(false);
  }
  // Each move on the board is a route of its own under the task, and so are the holder's two
  // answers to a nudge (story 3.7), which move nothing.
  expect(taskMoves).toEqual([
    ...['claim', 'give-back', 'assign', 'submit', 'approve', 'send-back'],
    ...['still-on-it', 'snooze'],
  ]);
});

it('names each way a move on the board is refused, and reads a notification by its schema', () => {
  for (const refused of ['gone', 'holdLimit', 'noMember', 'noReason', 'moved', 'snoozed']) {
    expect(taskRefusedSchema.safeParse({ refused }).success, refused).toBe(true);
  }
  expect(taskRefusedSchema.safeParse({ refused: 'claimed' }).success).toBe(false);
  const told = {
    id: 'n1',
    kind: 'assigned',
    task: { id: 't1', title: 'Book a room' },
    by: 'Greta Example',
    to: null,
    at: '2026-12-01T09:00:00.000Z',
    over: false,
  };
  expect(notificationSchema.parse(told)).toEqual(told);
  const given = { ...told, kind: 'reassigned', to: 'Carl Example' };
  expect(notificationSchema.parse(given)).toEqual(given);
  expect(notificationSchema.safeParse({ ...told, kind: 'taken-back' }).success).toBe(true);
  expect(notificationSchema.safeParse({ ...told, kind: 'submitted' }).success).toBe(true);
  expect(notificationSchema.safeParse({ ...told, kind: 'approved' }).success).toBe(true);
  expect(notificationSchema.safeParse({ ...told, kind: 'sent-back' }).success).toBe(true);
  // The nudges of story 3.7, each a kind of its own, and nothing else.
  for (const kind of ['due-soon', 'due-today', 'quiet', 'returned', 'unanswered']) {
    expect(notificationSchema.safeParse({ ...told, kind }).success, kind).toBe(true);
  }
  expect(notificationSchema.safeParse({ ...told, kind: 'nudged' }).success).toBe(false);
  expect(notificationSchema.safeParse({ ...told, at: 'yesterday' }).success).toBe(false);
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
  const nobody = {
    holder: null,
    givenBack: null,
    reviewer: null,
    submission: null,
    sentBack: null,
    approved: null,
    asked: null,
    snoozedUntil: null,
  };
  const task: Task = {
    ...clear,
    ...nobody,
    id: 't',
    example: false,
    suggestedBy: null,
    yours: false,
  };
  const events = { ...task, teamId: 'events', size: 'small' as const, yours: true };
  const me = 'm1';
  expect(passesFilter(task, noFilter, me)).toBe(true);
  expect(passesFilter(task, { ...noFilter, team: 'events' }, me)).toBe(false);
  expect(passesFilter(events, { ...noFilter, team: 'events' }, me)).toBe(true);
  expect(passesFilter(task, { ...noFilter, size: 'small' }, me)).toBe(false);
  expect(passesFilter(events, { ...noFilter, size: 'small' }, me)).toBe(true);
  // "Mine" is what the reader suggested, and what they hold (story 3.3): not what another holds.
  const mine = { ...noFilter, mine: true };
  expect(passesFilter(task, mine, me)).toBe(false);
  expect(passesFilter(events, mine, me)).toBe(true);
  const held = { ...task, holder: { id: me, name: 'Me', photo: null } };
  expect(passesFilter(held, mine, me)).toBe(true);
  expect(passesFilter(held, mine, 'm2')).toBe(false);
  expect(passesFilter(events, { team: 'events', size: 'small', mine: true }, me)).toBe(true);
  expect(passesFilter(events, { team: 'events', size: 'large', mine: true }, me)).toBe(false);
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

it('lets no write of what a task says put it into a column of the board but Open: in progress is reached by a claim alone', () => {
  for (const state of ['in progress', 'in review', 'done']) {
    expect(newTaskSchema.safeParse({ ...clear, state }).success, state).toBe(false);
    expect(taskChangeSchema.safeParse({ ...clear, state }).success, state).toBe(false);
  }
});

it('takes a submission with a note and one to five https links, kept as given, and nothing less (story 3.4)', () => {
  const links = ['https://example.com/post', 'https://example.com/photos?set=1#top'];
  expect(submitSchema.parse({ note: '  Drafted the post.\nSent it. ', links })).toEqual({
    note: 'Drafted the post.\nSent it.',
    links,
  });
  const [link = ''] = links;
  // A space around an address is let go of: what is kept is the address.
  expect(submitSchema.parse({ note: 'Done.', links: [` ${link} `] }).links).toEqual([link]);
  for (const note of ['', '   ', 7, 'a'.repeat(taskLimits.text + 1)]) {
    expect(submitSchema.safeParse({ note, links }).success, JSON.stringify(note)).toBe(false);
  }
  // At least one link, and at most five, each once; each a web address that begins https.
  expect(submitSchema.safeParse({ note: 'Done.', links: [] }).success).toBe(false);
  const twice = submitSchema.safeParse({ note: 'Done.', links: [link, `${link}#top`, link] });
  expect(twice.success).toBe(false);
  expect(twice.error?.issues.map(({ path, code }) => [path.join('.'), code])).toEqual([
    ['links', 'custom'],
  ]);
  expect(submitSchema.safeParse({ note: 'Done.' }).success).toBe(false);
  const many = (count: number) => Array.from({ length: count }, (_, at) => `${link}/${at}`);
  expect(submitSchema.safeParse({ note: 'Done.', links: many(5) }).success).toBe(true);
  expect(submitSchema.safeParse({ note: 'Done.', links: many(6) }).success).toBe(false);
  for (const bad of [
    'http://example.com/post',
    'ftp://example.com/post',
    'example.com/post',
    'https://',
    'https://localhost/post',
    `https://example.com/${'a'.repeat(taskLimits.link)}`,
    7,
  ]) {
    const refused = submitSchema.safeParse({ note: 'Done.', links: [link, bad] });
    expect(refused.success, JSON.stringify(bad)).toBe(false);
    // The refusal names the link, so that a page can say which line.
    expect(refused.error?.issues.map(({ path }) => path.join('.'))).toEqual(['links.1']);
  }
  // Browser clients can never forge server-only attribution fields.
  expect(submitSchema.safeParse({ note: 'Done.', links: [link], viaClaude: true }).success).toBe(
    false,
  );
});

it('counts a task in review as held, with one in progress: both toward the three', () => {
  expect(heldStates).toEqual(['in progress', 'in review']);
  expect(taskStates.filter(isHeld)).toEqual(['in progress', 'in review']);
  expect(mostHeld).toBe(3);
});

it('names a task’s reviewer by the one rule of answer A7: the team coordinator, else the publisher, else a lead, never the holder', () => {
  const chapter = { coordinator: 'carl', publisher: 'greta', leads: ['greta', 'lena'] };
  expect(reviewerOf(chapter, 'nora')).toBe('carl');
  // The coordinator did the work: whoever published it.
  expect(reviewerOf(chapter, 'carl')).toBe('greta');
  // No team, or a team with no coordinator: the publisher.
  expect(reviewerOf({ ...chapter, coordinator: null }, 'nora')).toBe('greta');
  // Published by nobody, as a chapter's first three tasks are: a lead, the first preferred.
  expect(reviewerOf({ ...chapter, coordinator: null, publisher: null }, 'nora')).toBe('greta');
  // The publisher did the work, and is the first lead: the next lead.
  expect(reviewerOf({ ...chapter, coordinator: null }, 'greta')).toBe('lena');
  // The one lead of a chapter holds a task they published: nobody is named.
  expect(reviewerOf({ coordinator: null, publisher: 'greta', leads: ['greta'] }, 'greta')).toBe(
    null,
  );
});

it('keeps as a template a task’s words and nothing of the task itself (story 3.8): no state, no due date, no holder, no publisher', () => {
  const task = {
    ...clear,
    id: 'task-1',
    example: false,
    suggestedBy: null,
    yours: false,
    holder: { id: 'member-1', name: 'Nora Example', photo: null },
    givenBack: null,
    reviewer: null,
    submission: null,
    sentBack: null,
    approved: null,
    asked: null,
    snoozedUntil: null,
  } satisfies Task;
  const template = templateOf(task);

  expect(template).toEqual({
    title: 'Book a room',
    why: 'Without a room there is no meetup.',
    done: 'A room for 40 is booked.',
    size: 'medium',
    teamId: null,
    playbookId: null,
  });
  // What is sent is read by the same shape: a state or a due date sent along is left out.
  expect(newTemplateSchema.parse({ ...template, state: 'open', due: '2027-03-12' })).toEqual(
    template,
  );
  // A template may lack why it matters and what done looks like, as a draft may; never a title.
  expect(newTemplateSchema.safeParse({ ...template, why: '', done: '' }).success).toBe(true);
  expect(newTemplateSchema.safeParse({ ...template, title: '  ' }).success).toBe(false);
  expect(newTemplateSchema.safeParse({ ...template, size: 'huge' }).success).toBe(false);
  for (const refused of ['noTeam', 'noPlaybook', 'templateExists']) {
    expect(templateRefusedSchema.safeParse({ refused }).success).toBe(true);
  }
  expect(templateRefusedSchema.safeParse({ refused: 'moved' }).success).toBe(false);
});
