import {
  chapterContentsSchema,
  feedSchema,
  feedPageSchema,
  notificationsSchema,
  notificationSchema,
  taskSchema,
  tasksSchema,
  type NewTask,
  type TaskChange,
} from '@nucleate/shared';
import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { askerHeader, chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import { chaptersOf } from '../directory/memberships';
import worker from '../index';

const origin = 'https://nucleate.test';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN}` };
type Asked = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

/** Asks as a page of the app does. */
const ask = (path: string, { headers, ...init }: Asked = {}) =>
  worker.fetch(
    new Request(origin + path, { ...init, headers: { Origin: origin, ...headers } }),
    env,
  );
const cookieOf = (answer: Response) => (answer.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';

// The demo data's ids, which every reset gives again.
const [events, welcome] = ['demo-alpha-team-1', 'demo-playbook-1'];
const startingTasks = [
  'Write a welcome post for new members',
  'Plan the first chapter meetup',
  'List three partners to contact',
];
const clear: NewTask = {
  title: 'Book a room for the spring meetup',
  why: 'Without a room there is no meetup.',
  done: 'A room for 40 people is booked for 12 March.',
  teamId: events,
  size: 'large',
  due: '2027-03-12',
  playbookId: welcome,
  state: 'open',
};

/** A browser signed in through the demo door, and what it asks of the tasks of a chapter. */
async function signedIn(person: string, chapter = person.split('.')[0]) {
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST' });
  const headers = { Cookie: cookieOf(door) };
  const at = `/api/c/${chapter}/tasks`;
  const send = (path: string, method: string, body: unknown) =>
    ask(at + path, { method, headers, body: JSON.stringify(body) });
  const tasks = async () => tasksSchema.parse(await (await ask(at, { headers })).json());
  const allNotices = async () =>
    notificationsSchema.parse(
      await (await ask(`/api/c/${chapter}/notifications`, { headers })).json(),
    ).notifications;
  return {
    allNotices,
    headers,
    tasks,
    task: async (id: string) => (await tasks()).tasks.find((row) => row.id === id),
    titles: async () => (await tasks()).tasks.map(({ title, state }) => `${title} (${state})`),
    write: (task: Partial<NewTask> = {}) => send('', 'POST', { ...clear, ...task }),
    change: (id: string, change: TaskChange | Record<string, unknown>) =>
      send(`/${id}`, 'PUT', change),
    claim: (id: string) => send(`/${id}/claim`, 'POST', {}),
    giveBack: (id: string, body: unknown = { reason: 'No time this week.' }) =>
      send(`/${id}/give-back`, 'POST', body),
    assign: (id: string, member: string, reason?: string) =>
      send(`/${id}/assign`, 'POST', { member, ...(reason !== undefined && { reason }) }),
    submit: (id: string, body: unknown = handedIn) => send(`/${id}/submit`, 'POST', body),
    approve: (id: string) => send(`/${id}/approve`, 'POST', {}),
    sendBack: (id: string, body: unknown = { comment: sentBackWith }) =>
      send(`/${id}/send-back`, 'POST', body),
    /** The chapter's finished work and this person's XP (story 3.5). */
    feed: async () => {
      const answer = await ask(`/api/c/${chapter}/feed`, { headers });
      expect(answer.status).toBe(200);
      const first = feedSchema.parse(await answer.json());
      const items = [...first.items];
      let next = first.next;
      while (next) {
        const older = await ask(`/api/c/${chapter}/feed?before=${encodeURIComponent(next)}`, {
          headers,
        });
        const page = feedPageSchema.parse(await older.json());
        items.push(...page.items);
        next = page.next;
      }
      return {
        xp: first.xp,
        mine: first.mine,
        items: items.filter((item) => item.kind === 'task'),
      };
    },
    /** What this person has been told, newest first. */
    told: async () => (await allNotices()).map((n) => notificationSchema.parse(n)),
  };
}
/** Alpha's people by the id of their row in the chapter. */
const alpha = {
  lead: 'member-demo-alpha.lead',
  coordinator: 'member-demo-alpha.coordinator',
  member1: 'member-demo-alpha.member1',
  member2: 'member-demo-alpha.member2',
  member3: 'member-demo-alpha.member3',
};
/** What a holder hands a task in with (story 3.4), as a page sends it. */
const handedIn = {
  note: 'Drafted the post with the newest members, and sent it to the list.',
  links: ['https://example.com/welcome-post', 'https://example.com/photos/welcome'],
};
/** The comment a reviewer sends work back with (story 3.5). */
const sentBackWith = 'Add the photos from the evening, and say how many came.';
/** The XP ledger of Alpha, in the order it was written, read from its own table. */
const ledger = async () =>
  runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) =>
    storage.sql
      .exec<Record<string, string | number | null>>(
        'SELECT member_id, amount, kind, task_id FROM xp_ledger ORDER BY rowid',
      )
      .toArray(),
  );
/** The submissions a task keeps, in order, read from Alpha's own table. */
const submissionsOf = async (taskId: string) =>
  runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) =>
    storage.sql
      .exec<Record<string, string | number | null>>(
        'SELECT id, member_id, note, links FROM submissions WHERE task_id = ? ORDER BY rowid',
        taskId,
      )
      .toArray(),
  );
/** The events a task's history keeps, in order. */
const eventsOf = async (taskId: string) =>
  (
    await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) =>
      storage.sql
        .exec<Record<string, string | number | null>>(
          'SELECT member_id, kind, detail, created_at FROM task_events WHERE task_id = ? ORDER BY rowid',
          taskId,
        )
        .toArray(),
    )
  ).map(({ member_id, kind, detail }) => ({ member_id, kind, detail }));
const written = async (answer: Response) => taskSchema.parse(await answer.json());
// The demo data's own task in Alpha, beside the three every chapter starts with.
const demoTask = 'Book a room for the winter meetup';
const finished = { id: 'demo-alpha-finished', title: 'Finish the welcome guide' };
const seededLedger = {
  member_id: alpha.member2,
  amount: 25,
  kind: 'task-approved',
  task_id: finished.id,
};
const seededAward = {
  id: finished.id + '-award',
  task: finished,
  kind: 'task-approved',
  xp: 25,
  at: '2026-11-28T09:00:00.000Z',
};
const seededEntry = {
  id: 'task-' + seededAward.id,
  kind: 'task',
  task: finished,
  by: { id: alpha.member2, name: 'Anton Example', photo: null },
  xp: 25,
  at: seededAward.at,
};
const initialBoard = [
  `${finished.title} (done)`,
  ...[...startingTasks, demoTask].map((title) => `${title} (open)`),
];

/** What Alpha's store keeps of its tasks, read from its own table. */
const rows = () =>
  runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) =>
    storage.sql
      .exec<Record<string, string | number | null>>('SELECT * FROM tasks ORDER BY rowid')
      .toArray(),
  );

beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  await env.DIRECTORY.exec('DELETE FROM sessions');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('tells every member the tasks a chapter starts with, each a clear task on the board, and what a task is written with', async () => {
  for (const person of ['alpha.lead', 'alpha.coordinator', 'alpha.member1']) {
    const { tasks, teams, playbooks, xp, timeZone } = await (await signedIn(person)).tasks();
    expect(tasks.map(({ title }) => title)).toEqual([finished.title, ...startingTasks, demoTask]);
    const examples = tasks.filter((task) => task.example);
    expect(examples.map(({ title }) => title)).toEqual(startingTasks);
    for (const task of examples) {
      expect(task).toMatchObject({ state: 'open', example: true, suggestedBy: null });
      expect([task.why, task.done].every((words) => words.length > 20)).toBe(true);
    }
    expect(teams).toEqual([
      { id: events, name: 'Events' },
      { id: 'demo-alpha-team-2', name: 'Partnerships' },
    ]);
    expect(playbooks).toEqual([
      { id: 'demo-alpha-meetup', title: 'Prepare a meetup room' },
      { id: welcome, title: 'Welcome to your chapter workspace' },
    ]);
    // What every chapter starts with, until a lead sets something else.
    expect({ xp, timeZone }).toEqual({ xp: { small: 10, medium: 25, large: 50 }, timeZone: 'UTC' });
  }
});

it('has in the demo data one task that a lead published for a team, due three weeks after the reset', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T22:30:00Z'));
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
  const { tasks } = await (await signedIn('alpha.member1')).tasks();
  expect(tasks.at(-1)).toMatchObject({
    id: 'demo-alpha-task-1',
    title: demoTask,
    teamId: events,
    size: 'medium',
    due: '2026-12-22',
    state: 'open',
    example: false,
  });
  expect((await rows()).at(-1)).toMatchObject({
    published_by: 'member-demo-alpha.lead',
    published_at: Date.parse('2026-12-01T22:30:00Z'),
  });
  // Beta has one of its own, for one of its own teams.
  const ofBeta = (await (await signedIn('beta.member1')).tasks()).tasks.at(-1);
  expect(ofBeta).toMatchObject({ id: 'demo-beta-task-1', teamId: 'demo-beta-team-1' });
  expect(ofBeta?.title).not.toBe(demoTask);
});

it('tells the XP of each size and the time zone as a lead set them', async () => {
  const asta = await signedIn('alpha.lead');
  const changed = await ask('/api/c/alpha/settings', {
    method: 'PATCH',
    headers: asta.headers,
    body: JSON.stringify({ xpLarge: 80, timeZone: 'Europe/Copenhagen' }),
  });
  expect(changed.status).toBe(200);
  // A member is told them with the tasks, though the settings themselves are a lead's.
  const alma = await signedIn('alpha.member1');
  expect(await alma.tasks()).toMatchObject({
    xp: { small: 10, medium: 25, large: 80 },
    timeZone: 'Europe/Copenhagen',
  });
});

it('lets a lead and a coordinator publish a task, with all it says, and says who published it and when', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  for (const [person, publisher] of [
    ['alpha.lead', 'member-demo-alpha.lead'],
    ['alpha.coordinator', 'member-demo-alpha.coordinator'],
  ] as const) {
    const answer = await (await signedIn(person)).write({ title: `By ${person}` });
    expect(answer.status).toBe(201);
    expect(await written(answer)).toMatchObject({ ...clear, title: `By ${person}` });
    expect((await rows()).at(-1)).toMatchObject({
      published_by: publisher,
      published_at: Date.parse('2026-12-01T09:00:00Z'),
      suggested_by: null,
      example: 0,
    });
  }
  // Every member finds both on the board, after the three it started with.
  expect(await (await signedIn('alpha.member2')).titles()).toEqual([
    ...initialBoard,
    'By alpha.lead (open)',
    'By alpha.coordinator (open)',
  ]);
});

it('lets a member neither publish nor write a draft, nor change a task: 403, and nothing is kept', async () => {
  const [alma, asta] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  const draft = await written(await asta.write({ state: 'draft' }));
  const before = await rows();

  expect((await alma.write()).status).toBe(403);
  expect((await alma.write({ state: 'draft' })).status).toBe(403);
  expect((await alma.change(draft.id, { ...clear, state: 'open' })).status).toBe(403);
  expect((await alma.change(draft.id, { state: 'declined' })).status).toBe(403);
  // The same for a task that is nowhere: a member is not told which ids there are.
  expect((await alma.change('no-such-task', { state: 'declined' })).status).toBe(403);

  expect(await rows()).toEqual(before);
});

it('gives a member who coordinates a team nothing a member lacks, also for that team: chapter roles alone publish (answer A34)', async () => {
  // Agnes, a member, is the team coordinator of Partnerships, by the demo data.
  const [agnes, alma] = [await signedIn('alpha.member3'), await signedIn('alpha.member1')];
  const partnerships = 'demo-alpha-team-2';
  const teams = await ask('/api/c/alpha/teams', { headers: agnes.headers });
  const { teams: listed } = await teams.json<{ teams: { id: string; coordinator: string }[] }>();
  expect(listed.find(({ id }) => id === partnerships)?.coordinator).toBe(
    'member-demo-alpha.member3',
  );
  const forHerTeam = { teamId: partnerships };
  const suggested = await written(await alma.write({ ...forHerTeam, state: 'suggested' }));
  const before = await rows();

  expect((await agnes.write({ ...forHerTeam, state: 'draft' })).status).toBe(403);
  expect((await agnes.write(forHerTeam)).status).toBe(403);
  // Deciding on a suggestion for her own team is not hers either: neither way.
  expect((await agnes.change(suggested.id, { ...clear, ...forHerTeam })).status).toBe(403);
  expect((await agnes.change(suggested.id, { state: 'declined' })).status).toBe(403);
  expect(await rows()).toEqual(before);
  // She suggests, like any member, and is not told Alma's suggestion.
  expect((await agnes.write({ ...forHerTeam, title: 'Hers', state: 'suggested' })).status).toBe(
    201,
  );
  expect(await agnes.titles()).toEqual([...initialBoard, 'Hers (suggested)']);
});

it('publishes no task that does not say why it matters and what done looks like: 400, new or kept as a draft, and nothing is kept', async () => {
  const asta = await signedIn('alpha.lead');
  const draft = await written(await asta.write({ why: '', done: '', state: 'draft' }));
  const before = await rows();

  for (const blank of ['', '   ', '\n\t']) {
    for (const lacking of [{ done: blank }, { why: blank }, { why: blank, done: blank }]) {
      expect((await asta.write(lacking)).status, JSON.stringify(lacking)).toBe(400);
      expect((await asta.change(draft.id, { ...clear, ...lacking })).status).toBe(400);
    }
  }
  expect(await rows()).toEqual(before);

  // The same draft, once it says it, is published.
  const published = await asta.change(draft.id, { ...clear, done: 'The room is booked.' });
  expect(await written(published)).toMatchObject({ state: 'open', done: 'The room is booked.' });
});

it('keeps a draft for those who may publish, and off the board for everybody else, until it is published', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  const [asta, aksel, alma] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.coordinator'),
    await signedIn('alpha.member1'),
  ];
  const draft = await written(await asta.write({ title: 'A draft', done: '', state: 'draft' }));
  expect(draft).toMatchObject({ state: 'draft', done: '' });

  // A draft is every publisher's, and no member's: not among the tasks, and not at `/contents`.
  expect(await asta.titles()).toEqual([...initialBoard, 'A draft (draft)']);
  expect(await aksel.titles()).toEqual([...initialBoard, 'A draft (draft)']);
  expect(await alma.titles()).toEqual(initialBoard);
  const contents = await ask('/api/c/alpha/contents', { headers: alma.headers });
  const listed = chapterContentsSchema.parse(await contents.json()).tasks;
  expect(listed.map(({ title }) => title).sort()).toEqual(
    [finished.title, ...startingTasks, demoTask].sort(),
  );
  expect((await rows()).at(-1)).toMatchObject({ published_by: null, published_at: null });

  // Saved again as a draft, with other words; then published, by the coordinator, a day later.
  const saved = await asta.change(draft.id, { ...clear, title: 'A better draft', state: 'draft' });
  expect(await written(saved)).toMatchObject({ title: 'A better draft', state: 'draft' });
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-02T09:00:00Z'));
  const published = await aksel.change(draft.id, { ...clear, title: 'Published' });
  expect(await written(published)).toMatchObject({
    id: draft.id,
    title: 'Published',
    state: 'open',
  });
  expect((await rows()).at(-1)).toMatchObject({
    published_by: 'member-demo-alpha.coordinator',
    published_at: Date.parse('2026-12-02T09:00:00Z'),
  });
  expect(await alma.titles()).toEqual([...initialBoard, 'Published (open)']);
});

it('writes over no task that is on the board: publishing twice, or by two at once, publishes once', async () => {
  const [asta, aksel] = [await signedIn('alpha.lead'), await signedIn('alpha.coordinator')];
  const draft = await written(await asta.write({ state: 'draft' }));
  const both = await Promise.all([
    asta.change(draft.id, { ...clear, title: 'Asta’s' }),
    aksel.change(draft.id, { ...clear, title: 'Aksel’s' }),
  ]);
  expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
  const kept = (await asta.tasks()).tasks.find(({ id }) => id === draft.id);
  const first = both.find(({ status }) => status === 200);
  expect(kept).toEqual(first && (await written(first)));
  const before = await rows();

  // Not published again, not made a draft again, and not declined: each is told it moved.
  for (const change of [clear, { ...clear, state: 'draft' }, { state: 'declined' }] as const) {
    const refused = await asta.change(draft.id, change);
    expect([refused.status, await refused.json()]).toEqual([409, { refused: 'moved' }]);
  }
  // One of the tasks a chapter starts with is on the board as well.
  expect((await asta.change('demo-task-1', { state: 'declined' })).status).toBe(409);
  expect(await rows()).toEqual(before);
});

it('lets every member suggest a task, shows it to its member and to those who may publish, and to nobody else', async () => {
  const [alma, anton, aksel] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.coordinator'),
  ];
  const answer = await alma.write({ title: 'A quiz night', done: '', state: 'suggested' });
  expect(answer.status).toBe(201);
  expect(await written(answer)).toMatchObject({
    state: 'suggested',
    suggestedBy: 'Alma Example',
  });
  expect((await rows()).at(-1)).toMatchObject({
    suggested_by: 'member-demo-alpha.member1',
    published_by: null,
  });

  expect(await alma.titles()).toEqual([...initialBoard, 'A quiz night (suggested)']);
  expect(await aksel.titles()).toEqual([...initialBoard, 'A quiz night (suggested)']);
  expect(await anton.titles()).toEqual(initialBoard);
  // A lead's own suggestion is one like any other.
  expect((await (await signedIn('alpha.lead')).write({ state: 'suggested' })).status).toBe(201);
});

it('tells each member which tasks they suggested themselves, also once one is published', async () => {
  const [alma, anton, aksel] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.coordinator'),
  ];
  const quiz = await written(await alma.write({ title: 'A quiz night', state: 'suggested' }));
  expect(quiz.yours).toBe(true);
  const yours = async (asker: typeof alma) =>
    (await asker.tasks()).tasks.filter((task) => task.yours).map(({ title }) => title);
  expect(await yours(alma)).toEqual(['A quiz night']);
  // To the coordinator who decides it is somebody's, and not his.
  expect(await yours(aksel)).toEqual([]);

  const published = await written(await aksel.change(quiz.id, { ...clear, title: 'A quiz night' }));
  // Not his for having published it, and still hers on the board; nobody else's.
  expect(published.yours).toBe(false);
  expect(await yours(alma)).toEqual(['A quiz night']);
  expect(await yours(anton)).toEqual([]);
  expect(await yours(aksel)).toEqual([]);
});

it('lets a lead or coordinator decide on a suggestion: published with their changes, or declined, which can be taken back', async () => {
  const [alma, asta, aksel] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.lead'),
    await signedIn('alpha.coordinator'),
  ];
  const [quiz, stickers] = [
    await written(await alma.write({ title: 'A quiz night', state: 'suggested' })),
    await written(await alma.write({ title: 'Stickers', done: '', state: 'suggested' })),
  ];

  // Published by the coordinator, with a size of his choosing: it stays her suggestion.
  const published = await aksel.change(quiz.id, { ...clear, title: 'A quiz night', size: 'small' });
  expect(await written(published)).toMatchObject({
    state: 'open',
    size: 'small',
    suggestedBy: 'Alma Example',
  });

  // Declined by the lead: as she wrote it, and still hers to see. Twice answers the same.
  const declined = await asta.change(stickers.id, { state: 'declined' });
  const again = await aksel.change(stickers.id, { state: 'declined' });
  // To whoever decides, it is as its member wrote it, and not theirs.
  const asDecided = { ...stickers, state: 'declined', yours: false };
  expect(await written(declined)).toEqual(asDecided);
  expect([again.status, await written(again)]).toEqual([200, asDecided]);
  expect(await alma.titles()).toEqual([
    ...initialBoard,
    'A quiz night (open)',
    'Stickers (declined)',
  ]);
  // A suggestion is no draft: it is published or declined, not kept as somebody else's draft.
  const asDraft = await asta.change(stickers.id, { ...clear, state: 'draft' });
  expect([asDraft.status, await asDraft.json()]).toEqual([409, { refused: 'moved' }]);
  // Without what done looks like it is not published; with it, the decision is taken back.
  expect((await asta.change(stickers.id, { ...clear, done: '' })).status).toBe(400);
  const afterAll = await asta.change(stickers.id, { ...clear, title: 'Stickers' });
  expect(await written(afterAll)).toMatchObject({ state: 'open', suggestedBy: 'Alma Example' });
});

it('keeps who decided against a suggestion and when, and a second decision against it replaces neither', async () => {
  const [alma, asta, aksel] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.lead'),
    await signedIn('alpha.coordinator'),
  ];
  const stickers = await written(await alma.write({ title: 'Stickers', state: 'suggested' }));
  expect((await rows()).at(-1)).toMatchObject({ decided_by: null, decided_at: null });

  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-02T09:00:00Z'));
  expect((await asta.change(stickers.id, { state: 'declined' })).status).toBe(200);
  const decided = {
    state: 'declined',
    decided_by: 'member-demo-alpha.lead',
    decided_at: Date.parse('2026-12-02T09:00:00Z'),
  };
  expect((await rows()).at(-1)).toMatchObject({ ...decided, published_by: null });
  const afterTheFirst = await rows();

  // The coordinator decides the same a day later: the row is as the lead's decision left it.
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-03T09:00:00Z'));
  expect((await aksel.change(stickers.id, { state: 'declined' })).status).toBe(200);
  expect(await rows()).toEqual(afterTheFirst);

  // Published after all: who published it and when joins who had decided against it.
  expect((await aksel.change(stickers.id, { ...clear, title: 'Stickers' })).status).toBe(200);
  expect((await rows()).at(-1)).toMatchObject({
    ...decided,
    state: 'open',
    published_by: 'member-demo-alpha.coordinator',
    published_at: Date.parse('2026-12-03T09:00:00Z'),
  });
  // A task that was never decided against names nobody.
  expect((await rows()).slice(0, 4).map((row) => row.decided_by)).toEqual([null, null, null, null]);
});

it('of two who decide on one suggestion at the same moment, takes the first, and tells the second it moved', async () => {
  const [alma, asta, aksel] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.lead'),
    await signedIn('alpha.coordinator'),
  ];
  const quiz = await written(await alma.write({ state: 'suggested' }));
  const [publishing, declining] = await Promise.all([
    asta.change(quiz.id, clear),
    aksel.change(quiz.id, { state: 'declined' }),
  ]);
  // Whichever the store served first: published, the decision against is refused; declined, the
  // publishing takes it back, which is a move the table allows.
  expect(publishing.status).toBe(200);
  expect([200, 409]).toContain(declining.status);
  expect((await asta.tasks()).tasks.find(({ id }) => id === quiz.id)?.state).toBe('open');
});

it('takes a team and a playbook of this chapter only, or none, and says which it does not know', async () => {
  const asta = await signedIn('alpha.lead');
  const before = await rows();
  const draft = { ...clear, state: 'draft' } as const;

  // Beta's team has an id of the same form; Alpha's store has never heard of it.
  for (const [named, refused] of [
    [{ teamId: 'demo-beta-team-1' }, 'noTeam'],
    [{ teamId: 'member-demo-alpha.lead' }, 'noTeam'],
    [{ playbookId: 'demo-task-1' }, 'noPlaybook'],
    [{ teamId: 'nowhere', playbookId: 'nowhere' }, 'noTeam'],
  ] as const) {
    const answer = await asta.write({ ...draft, ...named });
    expect([answer.status, await answer.json()], JSON.stringify(named)).toEqual([409, { refused }]);
  }
  expect(await rows()).toEqual(before);

  const bare = await asta.write({ ...draft, teamId: null, playbookId: null, due: null });
  const kept = await written(bare);
  expect(kept).toMatchObject({ teamId: null, playbookId: null, due: null });
  const changed = await asta.change(kept.id, { ...draft, playbookId: 'demo-beta-playbook' });
  expect([changed.status, await changed.json()]).toEqual([409, { refused: 'noPlaybook' }]);
  expect((await asta.tasks()).tasks.find(({ id }) => id === kept.id)).toEqual(kept);
});

it('refuses words it cannot use with 400, before any store is asked', async () => {
  const asta = await signedIn('alpha.lead');
  const draft = await written(await asta.write({ state: 'draft' }));
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  const unusable = [
    { title: '' },
    { title: '   ' },
    { title: 'a'.repeat(81) },
    { why: 'a'.repeat(601) },
    { done: 7 },
    { size: 'huge' },
    { due: '12 March' },
    { due: '2027-02-30' },
    { teamId: '' },
    { teamId: 'a'.repeat(65) },
    { state: 'declined' },
    { state: 'done' },
  ];
  for (const wrong of unusable) {
    const answer = await asta.write(wrong as Partial<NewTask>);
    expect(answer.status, JSON.stringify(wrong)).toBe(400);
  }
  for (const body of ['', 'null', '[]', '{}', '{"state":"suggested"}', 'not json']) {
    const answer = await ask('/api/c/alpha/tasks', { method: 'POST', headers: asta.headers, body });
    expect(answer.status, body).toBe(400);
  }
  // A change says all a task says, or the decision against it and nothing else.
  for (const change of [{}, { state: 'open' }, { ...clear, state: 'suggested' }]) {
    expect((await asta.change(draft.id, change)).status, JSON.stringify(change)).toBe(400);
  }
  expect((await asta.change('a'.repeat(65), { state: 'declined' })).status).toBe(400);
  // The membership check asked the directory; no store was opened for any of them.
  expect(reached).not.toHaveBeenCalled();
});

it('answers 404 for a task that is not there, to somebody who may change tasks', async () => {
  const asta = await signedIn('alpha.lead');
  expect((await asta.change('no-such-task', { state: 'declined' })).status).toBe(404);
  expect((await asta.change('no-such-task', clear)).status).toBe(404);
});

it('reads a task from before story 3.1 as a draft: a title alone, for those who may publish', async () => {
  await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) => {
    storage.sql.exec(
      "INSERT INTO tasks (id, title, example, created_at) VALUES ('old', 'An old task', 0, 1)",
    );
  });
  const old = (await (await signedIn('alpha.lead')).tasks()).tasks.find(({ id }) => id === 'old');
  expect(old).toMatchObject({ state: 'draft', why: '', done: '', size: 'medium', due: null });
  expect(await (await signedIn('alpha.member1')).titles()).toEqual(initialBoard);
});

it('loads the demo data again over tasks that name a team, a playbook and the member who suggested them', async () => {
  const [alma, asta] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  expect((await alma.write({ state: 'suggested' })).status).toBe(201);
  expect((await asta.write()).status).toBe(201);

  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);

  expect(await asta.titles()).toEqual(initialBoard);
});

/** What a tab's socket is answered next: a message, or the close that ended it. */
const next = (socket: WebSocket) =>
  new Promise<string>((resolve) => {
    socket.addEventListener('message', (event) => {
      resolve(String(event.data));
    });
    socket.addEventListener('close', ({ code }) => {
      resolve(`closed ${code}`);
    });
  });
it('lets any member claim an open task: it is in progress under their name, with their photo, and a member who holds nothing is told so', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  const [alma, anton] = [await signedIn('alpha.member1'), await signedIn('alpha.member2')];
  const before = await alma.task('demo-task-1');
  expect(before).toMatchObject({ state: 'open', holder: null, givenBack: null });
  const claimed = await alma.claim('demo-task-1');
  expect(claimed.status).toBe(200);
  expect(await written(claimed)).toMatchObject({
    id: 'demo-task-1',
    state: 'in progress',
    holder: { id: alpha.member1, name: 'Alma Example', photo: null },
  });
  expect((await rows())[0]).toMatchObject({
    state: 'in progress',
    holder_id: alpha.member1,
    held_at: Date.parse('2026-12-01T09:00:00Z'),
  });
  expect(await eventsOf('demo-task-1')).toEqual([
    { member_id: alpha.member1, kind: 'claimed', detail: '' },
  ]);
  // Every member sees who holds it; a lead and a coordinator claim like anybody.
  expect((await anton.task('demo-task-1'))?.holder?.name).toBe('Alma Example');
  expect((await (await signedIn('alpha.lead')).claim('demo-task-2')).status).toBe(200);
  expect((await (await signedIn('alpha.coordinator')).claim('demo-task-3')).status).toBe(200);
  expect(await anton.titles()).toEqual([
    `${finished.title} (done)`,
    ...startingTasks.map((title) => `${title} (in progress)`),
    `${demoTask} (open)`,
  ]);
  // Claiming is nobody's notification: nothing is told.
  expect(await alma.told()).toEqual([]);
});

it('lets a member hold three tasks and no more: the fourth claim says why, and so does an assignment to them', async () => {
  const [alma, asta] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  for (const id of ['demo-task-1', 'demo-task-2', 'demo-task-3']) {
    expect((await alma.claim(id)).status).toBe(200);
  }
  const before = await rows();
  const fourth = await alma.claim('demo-alpha-task-1');
  expect([fourth.status, await fourth.json()]).toEqual([409, { refused: 'holdLimit' }]);
  const given = await asta.assign('demo-alpha-task-1', alpha.member1);
  expect([given.status, await given.json()]).toEqual([409, { refused: 'holdLimit' }]);
  expect(await rows()).toEqual(before);
  // Given one back, she can claim again.
  expect((await alma.giveBack('demo-task-1')).status).toBe(200);
  expect((await alma.claim('demo-alpha-task-1')).status).toBe(200);
});

it('lets the holder give a task back with a reason, which is kept and told with the open task; nobody else can', async () => {
  const [alma, anton, asta] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.lead'),
  ];
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  const before = await rows();
  // Not another member's to give back (a lead's it is, on her behalf: answer A36, below); a
  // reason is needed.
  expect((await anton.giveBack('demo-task-1')).status).toBe(403);
  for (const body of [{}, { reason: '' }, { reason: '   ' }, { reason: 'a'.repeat(141) }]) {
    expect((await alma.giveBack('demo-task-1', body)).status, JSON.stringify(body)).toBe(400);
  }
  expect(await rows()).toEqual(before);

  const back = await alma.giveBack('demo-task-1', { reason: '  No time\nthis week. ' });
  expect(await written(back)).toMatchObject({
    state: 'open',
    holder: null,
    givenBack: { by: 'Alma Example', reason: 'No time this week.' },
  });
  expect((await rows())[0]).toMatchObject({ state: 'open', holder_id: null, held_at: null });
  expect(await eventsOf('demo-task-1')).toEqual([
    { member_id: alpha.member1, kind: 'claimed', detail: '' },
    { member_id: alpha.member1, kind: 'given-back', detail: 'No time this week.' },
  ]);
  // Given back twice: Alma holds it no more, 403; the lead, who may, finds it moved. Claimed
  // again, the reason is no longer told.
  expect((await alma.giveBack('demo-task-1')).status).toBe(403);
  const again = await asta.giveBack('demo-task-1');
  expect([again.status, await again.json()]).toEqual([409, { refused: 'moved' }]);
  expect(await written(await anton.claim('demo-task-1'))).toMatchObject({ givenBack: null });
});

it('lets a lead or coordinator assign an open task to a member, who is told; a member cannot, and nobody who is not here is given one', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  const [asta, aksel, alma] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.coordinator'),
    await signedIn('alpha.member1'),
  ];
  expect((await alma.assign('demo-task-1', alpha.member2)).status).toBe(403);
  for (const nobody of ['member-demo-beta.member1', 'no-such-member']) {
    const refused = await asta.assign('demo-task-1', nobody);
    expect([refused.status, await refused.json()], nobody).toEqual([409, { refused: 'noMember' }]);
  }
  expect((await asta.assign('demo-task-1', 5 as unknown as string)).status).toBe(400);

  const assigned = await asta.assign('demo-task-1', alpha.member2);
  expect(await written(assigned)).toMatchObject({
    state: 'in progress',
    holder: { id: alpha.member2, name: 'Anton Example' },
  });
  expect(await eventsOf('demo-task-1')).toEqual([
    { member_id: alpha.lead, kind: 'assigned', detail: alpha.member2 },
  ]);
  // The coordinator assigns too, to himself: he is not told what he did himself.
  expect((await aksel.assign('demo-task-2', alpha.coordinator)).status).toBe(200);
  expect(await aksel.told()).toEqual([]);
  // Anton is told, and nobody else: not Alma, not the lead who did it.
  const anton = await signedIn('alpha.member2');
  expect(await anton.told()).toEqual([
    {
      id: expect.any(String) as string,
      kind: 'assigned',
      task: { id: 'demo-task-1', title: startingTasks[0] },
      by: 'Asta Example',
      to: null,
      at: '2026-12-01T09:00:00.000Z',
      over: false,
    },
  ]);
  expect(await alma.told()).toEqual([]);
  expect(await asta.told()).toEqual([]);
  // A paused member is given nothing: they are nobody here.
  const paused = await ask(`/api/c/alpha/people/${alpha.member1}`, {
    method: 'PATCH',
    headers: asta.headers,
    body: JSON.stringify({ status: 'paused' }),
  });
  expect(paused.status).toBe(200);
  const toPaused = await asta.assign('demo-task-3', alpha.member1);
  expect([toPaused.status, await toPaused.json()]).toEqual([409, { refused: 'noMember' }]);
});

it('lets a lead or coordinator give a held task back on the holder’s behalf, with a reason kept, and tells the holder; a member cannot (answer A36)', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  const [alma, anton, asta, aksel] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.lead'),
    await signedIn('alpha.coordinator'),
  ];
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  expect((await alma.claim('demo-task-2')).status).toBe(200);
  // Another member is refused by role, before the task is looked at: 403, also for an open task.
  expect((await anton.giveBack('demo-task-1')).status).toBe(403);
  expect((await anton.giveBack('demo-task-3')).status).toBe(403);
  // The lead, on Alma's behalf, with a reason; the coordinator too.
  const back = await asta.giveBack('demo-task-1', { reason: 'Alma is away this week.' });
  expect(await written(back)).toMatchObject({
    state: 'open',
    holder: null,
    givenBack: { by: 'Asta Example', reason: 'Alma is away this week.' },
  });
  expect((await aksel.giveBack('demo-task-2', { reason: 'Handed on.' })).status).toBe(200);
  expect(await eventsOf('demo-task-1')).toEqual([
    { member_id: alpha.member1, kind: 'claimed', detail: '' },
    { member_id: alpha.lead, kind: 'given-back', detail: 'Alma is away this week.' },
  ]);
  // Alma is told, once for each; nobody else is.
  expect((await alma.told()).map(({ kind, task, by, to }) => ({ kind, task, by, to }))).toEqual([
    {
      kind: 'taken-back',
      task: { id: 'demo-task-2', title: startingTasks[1] },
      by: 'Aksel Example',
      to: null,
    },
    {
      kind: 'taken-back',
      task: { id: 'demo-task-1', title: startingTasks[0] },
      by: 'Asta Example',
      to: null,
    },
  ]);
  expect(await anton.told()).toEqual([]);
  expect(await asta.told()).toEqual([]);
  // A lead who holds a task gives it back as its holder: nobody is told.
  expect((await asta.claim('demo-task-3')).status).toBe(200);
  expect((await asta.giveBack('demo-task-3', { reason: 'No time.' })).status).toBe(200);
  expect(await asta.told()).toEqual([]);
  // Given back already: moved, to the lead as to the holder.
  const again = await asta.giveBack('demo-task-1', { reason: 'Twice.' });
  expect([again.status, await again.json()]).toEqual([409, { refused: 'moved' }]);
});

it('lets a lead or coordinator give a held task to somebody else, with a reason, in one move: both are told, the events say it, and the limit holds (answer A36)', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  const [alma, anton, asta] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.lead'),
  ];
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  const before = await rows();
  // A member cannot; a lead must say why; the holder is not somebody else.
  expect((await anton.assign('demo-task-1', alpha.member2, 'Mine now.')).status).toBe(403);
  const noReason = await asta.assign('demo-task-1', alpha.member2);
  expect([noReason.status, await noReason.json()]).toEqual([409, { refused: 'noReason' }]);
  const same = await asta.assign('demo-task-1', alpha.member1, 'To herself.');
  expect([same.status, await same.json()]).toEqual([409, { refused: 'gone' }]);
  expect(await rows()).toEqual(before);

  const given = await asta.assign('demo-task-1', alpha.member2, 'Alma is away this week.');
  expect(await written(given)).toMatchObject({
    state: 'in progress',
    holder: { id: alpha.member2, name: 'Anton Example' },
    givenBack: null,
  });
  expect(await eventsOf('demo-task-1')).toEqual([
    { member_id: alpha.member1, kind: 'claimed', detail: '' },
    { member_id: alpha.lead, kind: 'given-back', detail: 'Alma is away this week.' },
    { member_id: alpha.lead, kind: 'assigned', detail: alpha.member2 },
  ]);
  const toldOf = async (who: typeof alma) =>
    (await who.told()).map(({ kind, task, by, to }) => ({ kind, task, by, to }));
  const task = { id: 'demo-task-1', title: startingTasks[0] };
  expect(await toldOf(alma)).toEqual([
    { kind: 'reassigned', task, by: 'Asta Example', to: 'Anton Example' },
  ]);
  expect(await toldOf(anton)).toEqual([{ kind: 'assigned', task, by: 'Asta Example', to: null }]);
  expect(await asta.told()).toEqual([]);

  // Somebody who holds three takes no fourth this way either, and nothing is taken from Anton.
  for (const id of ['demo-task-2', 'demo-task-3', 'demo-alpha-task-1']) {
    expect((await alma.claim(id)).status).toBe(200);
  }
  const held = await rows();
  const full = await asta.assign('demo-task-1', alpha.member1, 'Back to Alma.');
  expect([full.status, await full.json()]).toEqual([409, { refused: 'holdLimit' }]);
  expect(await rows()).toEqual(held);
  // Given back on Alma's behalf and then assigned, open, without a reason, as before.
  expect((await asta.giveBack('demo-task-2', { reason: 'Freed.' })).status).toBe(200);
  expect((await asta.assign('demo-task-2', alpha.member2)).status).toBe(200);
  expect((await eventsOf('demo-task-2')).slice(1)).toEqual([
    { member_id: alpha.lead, kind: 'given-back', detail: 'Freed.' },
    { member_id: alpha.lead, kind: 'assigned', detail: alpha.member2 },
  ]);
});

it('names a paused holder’s photo to nobody: the holder is told through the one projection of a member', async () => {
  const [alma, anton, asta] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.lead'),
  ];
  const photo = await ask('/api/c/alpha/me/photo', {
    method: 'PUT',
    headers: { ...alma.headers, 'Content-Type': 'image/jpeg' },
    body: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]),
  });
  expect(photo.status).toBe(200);
  const { photo: named } = await photo.json<{ photo: string }>();
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  expect((await anton.task('demo-task-1'))?.holder).toEqual({
    id: alpha.member1,
    name: 'Alma Example',
    photo: named,
  });
  const paused = await ask(`/api/c/alpha/people/${alpha.member1}`, {
    method: 'PATCH',
    headers: asta.headers,
    body: JSON.stringify({ status: 'paused' }),
  });
  expect(paused.status).toBe(200);
  // Still the holder, by name; the photo is served to nobody (story 2.5), so it is named to nobody.
  for (const who of [anton, asta]) {
    expect((await who.task('demo-task-1'))?.holder).toEqual({
      id: alpha.member1,
      name: 'Alma Example',
      photo: null,
    });
  }
});

it('tells a member whose suggestion somebody else published, newest first, and keeps the list to their own', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  const [alma, aksel] = [await signedIn('alpha.member1'), await signedIn('alpha.coordinator')];
  const quiz = await written(await alma.write({ title: 'A quiz night', state: 'suggested' }));
  expect((await aksel.change(quiz.id, { ...clear, title: 'A quiz night' })).status).toBe(200);
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-02T09:00:00Z'));
  expect((await aksel.assign('demo-task-1', alpha.member1)).status).toBe(200);
  expect(
    (await alma.told()).map(({ kind, task, by, to, at }) => ({ kind, task, by, to, at })),
  ).toEqual([
    {
      kind: 'assigned',
      task: { id: 'demo-task-1', title: startingTasks[0] },
      by: 'Aksel Example',
      to: null,
      at: '2026-12-02T09:00:00.000Z',
    },
    {
      kind: 'published',
      task: { id: quiz.id, title: 'A quiz night' },
      by: 'Aksel Example',
      to: null,
      at: '2026-12-01T09:00:00.000Z',
    },
  ]);
  // Publishing one's own suggestion tells nobody.
  const own = await written(await aksel.write({ title: 'His own', state: 'suggested' }));
  expect((await aksel.change(own.id, { ...clear, title: 'His own' })).status).toBe(200);
  expect(await aksel.told()).toEqual([]);
  // Beta's people are told nothing of Alpha's.
  expect(await (await signedIn('beta.member1')).told()).toEqual([]);
});

it('of two who claim one task at the same moment, gives it to one and tells the other it has gone', async () => {
  const [alma, anton] = [await signedIn('alpha.member1'), await signedIn('alpha.member2')];
  const both = await Promise.all([alma.claim('demo-task-1'), anton.claim('demo-task-1')]);
  expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
  const lost = both.find(({ status }) => status === 409);
  expect(await lost?.json()).toEqual({ refused: 'gone' });
  const holders = (await rows()).filter(
    ({ holder_id, state }) => holder_id !== null && state !== 'done',
  );
  expect((await rows()).find((row) => row.id === finished.id)?.holder_id).toBe(alpha.member2);
  expect(holders).toHaveLength(1);
  expect([alpha.member1, alpha.member2]).toContain(holders[0]?.holder_id);
  // Claimed again by anybody, it has gone; a task in review or done would be no different.
  const late = await (await signedIn('alpha.lead')).claim('demo-task-1');
  expect([late.status, await late.json()]).toEqual([409, { refused: 'gone' }]);
});

it('writes nothing over a task somebody holds: a change sent as open is refused as moved, and the words and the holder stay', async () => {
  const [alma, asta] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  const before = await rows();
  for (const change of [clear, { ...clear, state: 'draft' }, { state: 'declined' }] as const) {
    const refused = await asta.change('demo-task-1', change);
    expect([refused.status, await refused.json()]).toEqual([409, { refused: 'moved' }]);
  }
  expect(await rows()).toEqual(before);
});

it('moves no task that is not on the board: a draft or a suggestion is no task to claim, give back or assign, 404', async () => {
  const [asta, alma] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  const draft = await written(await asta.write({ state: 'draft' }));
  const suggested = await written(await alma.write({ title: 'Hers', state: 'suggested' }));
  for (const id of [draft.id, suggested.id, 'no-such-task']) {
    expect((await alma.claim(id)).status, id).toBe(404);
    expect((await asta.claim(id)).status, id).toBe(404);
    expect((await alma.giveBack(id)).status, id).toBe(404);
    expect((await asta.assign(id, alpha.member2)).status, id).toBe(404);
  }
  // Each notification route is the member's own: a member who is nobody here is refused before any store.
  expect((await ask('/api/c/alpha/notifications')).status).toBe(401);
  expect((await ask('/api/c/beta/notifications', { headers: alma.headers })).status).toBe(404);
});

/** Whether a socket hears anything within a moment: what a tab of another chapter must not. */
const silence = (socket: WebSocket) =>
  Promise.race([
    next(socket),
    new Promise<string>((resolve) => {
      setTimeout(() => {
        resolve('nothing');
      }, 300);
    }),
  ]);

/** Opens a tab's socket into a chapter, as the app's page does: a websocket upgrade from its own page. */
async function tabOf(person: string, chapter = person.split('.')[0]) {
  const who = await signedIn(person, chapter);
  const opened = await ask(`/api/c/${chapter}/live`, {
    headers: { ...who.headers, Upgrade: 'websocket' },
  });
  expect(opened.status).toBe(101);
  const socket = opened.webSocket;
  if (!socket) throw new Error('The live route opened no websocket.');
  socket.accept();
  return { ...who, socket };
}

it('lets the holder hand a task in with a note and at least one link (story 3.4): it is in review and stays theirs, what was handed in is kept as given, and the reviewer is told', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  const [alma, anton, asta] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.lead'),
  ];
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  // Held and not yet handed in: the task names who will review it, and no submission.
  expect(await alma.task('demo-task-1')).toMatchObject({
    reviewer: { id: alpha.lead, name: 'Asta Example', photo: null },
    submission: null,
  });
  const sent = await alma.submit('demo-task-1', {
    note: '  Drafted the post.\nSent it to the list. ',
    links: [' https://example.com/welcome-post ', 'https://example.com/photos/welcome'],
  });
  expect(sent.status).toBe(200);
  expect(await written(sent)).toMatchObject({
    state: 'in review',
    holder: { id: alpha.member1, name: 'Alma Example' },
    reviewer: { id: alpha.lead, name: 'Asta Example' },
    submission: {
      note: 'Drafted the post.\nSent it to the list.',
      links: ['https://example.com/welcome-post', 'https://example.com/photos/welcome'],
      at: '2026-12-01T09:00:00.000Z',
    },
  });
  expect((await rows())[0]).toMatchObject({ state: 'in review', holder_id: alpha.member1 });
  const [submission] = await submissionsOf('demo-task-1');
  expect(submission).toMatchObject({
    member_id: alpha.member1,
    note: 'Drafted the post.\nSent it to the list.',
    links: JSON.stringify([
      'https://example.com/welcome-post',
      'https://example.com/photos/welcome',
    ]),
  });
  expect(await eventsOf('demo-task-1')).toEqual([
    { member_id: alpha.member1, kind: 'claimed', detail: '' },
    { member_id: alpha.member1, kind: 'submitted', detail: submission?.id },
  ]);
  // Every member reads what was handed in; the reviewer is told that work waits, nobody else is.
  expect((await anton.task('demo-task-1'))?.submission?.links).toHaveLength(2);
  expect(await asta.told()).toEqual([
    {
      id: expect.any(String) as string,
      kind: 'submitted',
      task: { id: 'demo-task-1', title: startingTasks[0] },
      by: 'Alma Example',
      to: null,
      at: '2026-12-01T09:00:00.000Z',
      over: false,
    },
  ]);
  expect(await alma.told()).toEqual([]);
  expect(await anton.told()).toEqual([]);
});

it('lets nobody but the holder hand a task in, 403 before anything is written; refuses what is not a submission with 400; and knows no task off the board, 404', async () => {
  const [alma, anton, aksel, asta] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.coordinator'),
    await signedIn('alpha.lead'),
  ];
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  const before = await rows();
  for (const other of [anton, aksel, asta]) {
    expect((await other.submit('demo-task-1')).status).toBe(403);
  }
  // A task nobody holds is nobody's to hand in.
  expect((await alma.submit('demo-task-2')).status).toBe(403);
  const [link = ''] = handedIn.links;
  for (const body of [
    {},
    { note: handedIn.note },
    { note: '', links: [link] },
    { note: '   ', links: [link] },
    { note: 'a'.repeat(601), links: [link] },
    { note: 'Done.', links: [] },
    { note: 'Done.', links: ['http://example.com/post'] },
    { note: 'Done.', links: ['example.com/post'] },
    { note: 'Done.', links: Array.from({ length: 6 }, (_, at) => `${link}/${at}`) },
    { note: 'Done.', links: [link, link] },
    { note: 'Done.', links: link },
  ]) {
    expect((await alma.submit('demo-task-1', body)).status, JSON.stringify(body)).toBe(400);
  }
  expect(await rows()).toEqual(before);
  expect(await submissionsOf('demo-task-1')).toEqual([]);
  expect(await asta.told()).toEqual([]);
  // A draft is no task to hand in, so nobody learns of one by its id.
  const draft = await written(await asta.write({ state: 'draft' }));
  expect((await alma.submit(draft.id)).status).toBe(404);
  expect((await alma.submit('no-such-task')).status).toBe(404);
});

it('takes a submission once: a second one, a claim, an assignment, a give-back and a change all find the task moved, so it stands until it is sent back', async () => {
  const [alma, anton, asta] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.lead'),
  ];
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  expect((await alma.submit('demo-task-1')).status).toBe(200);
  const before = [await rows(), await submissionsOf('demo-task-1')];
  const again = await alma.submit('demo-task-1', {
    note: 'Changed my mind.',
    links: handedIn.links,
  });
  expect([again.status, await again.json()]).toEqual([409, { refused: 'moved' }]);
  const back = await alma.giveBack('demo-task-1');
  expect([back.status, await back.json()]).toEqual([409, { refused: 'moved' }]);
  const taken = await anton.claim('demo-task-1');
  expect([taken.status, await taken.json()]).toEqual([409, { refused: 'gone' }]);
  const given = await asta.assign('demo-task-1', alpha.member2, 'Alma is away.');
  expect([given.status, await given.json()]).toEqual([409, { refused: 'gone' }]);
  const changed = await asta.change('demo-task-1', { ...clear, title: 'Written over' });
  expect([changed.status, await changed.json()]).toEqual([409, { refused: 'moved' }]);
  expect([await rows(), await submissionsOf('demo-task-1')]).toEqual(before);
});

it('counts a task in review as held: with one in review and two in progress, a fourth is refused, by claim and by assignment', async () => {
  const [alma, asta] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  for (const id of ['demo-task-1', 'demo-task-2', 'demo-task-3']) {
    expect((await alma.claim(id)).status).toBe(200);
  }
  expect((await alma.submit('demo-task-1')).status).toBe(200);
  const fourth = await alma.claim('demo-alpha-task-1');
  expect([fourth.status, await fourth.json()]).toEqual([409, { refused: 'holdLimit' }]);
  const given = await asta.assign('demo-alpha-task-1', alpha.member1);
  expect([given.status, await given.json()]).toEqual([409, { refused: 'holdLimit' }]);
  // One given back makes room; the one in review stays hers.
  expect((await alma.giveBack('demo-task-2')).status).toBe(200);
  expect((await alma.claim('demo-alpha-task-1')).status).toBe(200);
  expect((await rows())[0]).toMatchObject({ state: 'in review', holder_id: alpha.member1 });
});

it('names who will review a held task by the one rule (answer A7): the team coordinator, else the publisher, else a lead, never the holder, and only somebody who can review', async () => {
  const [alma, aksel, asta, agnes] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.coordinator'),
    await signedIn('alpha.lead'),
    await signedIn('alpha.member3'),
  ];
  const reviewerOf = async (who: Awaited<ReturnType<typeof signedIn>>, id: string) =>
    (await who.tasks()).tasks.find((task) => task.id === id)?.reviewer?.id ?? null;
  // Open: nobody holds it, so nobody is named yet.
  expect(await reviewerOf(alma, 'demo-alpha-task-1')).toBeNull();
  // The demo task is Events', whose team coordinator is Aksel: he reviews what Alma does.
  expect((await alma.claim('demo-alpha-task-1')).status).toBe(200);
  expect(await reviewerOf(alma, 'demo-alpha-task-1')).toBe(alpha.coordinator);
  // The team coordinator does the work himself: whoever published it, the lead.
  expect((await alma.giveBack('demo-alpha-task-1')).status).toBe(200);
  expect((await aksel.claim('demo-alpha-task-1')).status).toBe(200);
  expect(await reviewerOf(aksel, 'demo-alpha-task-1')).toBe(alpha.lead);
  // No team and published by nobody, as the first three tasks are: a lead.
  expect((await aksel.claim('demo-task-1')).status).toBe(200);
  expect(await reviewerOf(aksel, 'demo-task-1')).toBe(alpha.lead);
  // The chapter's one lead holds such a task: nobody can be named.
  expect((await asta.claim('demo-task-2')).status).toBe(200);
  expect(await reviewerOf(asta, 'demo-task-2')).toBeNull();
  // Partnerships' team coordinator is Agnes, a member; paused, she can review nothing, and the
  // publisher is named in her place.
  const partners = await written(await asta.write({ teamId: 'demo-alpha-team-2' }));
  expect((await alma.claim(partners.id)).status).toBe(200);
  expect(await reviewerOf(alma, partners.id)).toBe(alpha.member3);
  expect(await reviewerOf(agnes, partners.id)).toBe(alpha.member3);
  const paused = await ask(`/api/c/alpha/people/${alpha.member3}`, {
    method: 'PATCH',
    headers: asta.headers,
    body: JSON.stringify({ status: 'paused' }),
  });
  expect(paused.status).toBe(200);
  expect(await reviewerOf(alma, partners.id)).toBe(alpha.lead);
  // Handed in, the reviewer is who is told, and the task names them still.
  expect((await alma.submit(partners.id)).status).toBe(200);
  expect(await reviewerOf(alma, partners.id)).toBe(alpha.lead);
  expect((await asta.told()).map(({ kind, task }) => [kind, task.id])).toEqual([
    ['submitted', partners.id],
  ]);
});

it('tells the open tabs of a chapter, and of no other, that the board changed: a task published, and not a draft, a suggestion or a decision', async () => {
  const [alma, anton, birk] = [
    await tabOf('alpha.member1'),
    await tabOf('alpha.member2'),
    await tabOf('beta.member1'),
  ];
  const asta = await signedIn('alpha.lead');

  // What is not on the board is not every member's to know of: a draft, a suggestion and a
  // decision against one tell no tab anything.
  const quiet = Promise.all([silence(alma.socket), silence(anton.socket), silence(birk.socket)]);
  const draft = await written(await asta.write({ state: 'draft' }));
  const suggested = await written(await alma.write({ state: 'suggested' }));
  expect((await asta.change(suggested.id, { state: 'declined' })).status).toBe(200);
  expect(await quiet).toEqual(['nothing', 'nothing', 'nothing']);

  // Published, it is on the board: every tab of the chapter hears, and no tab of another.
  let heard = Promise.all([next(alma.socket), next(anton.socket)]);
  expect((await asta.change(draft.id, { ...clear, state: 'open' })).status).toBe(200);
  expect(await heard).toEqual(['tasks.changed', 'tasks.changed']);
  expect(await silence(birk.socket)).toBe('nothing');
  heard = Promise.all([next(alma.socket), next(anton.socket)]);
  expect((await asta.write()).status).toBe(201);
  expect(await heard).toEqual(['tasks.changed', 'tasks.changed']);

  // A claim, an assignment and a task given back are moves on the board: every tab hears.
  for (const move of [
    () => alma.claim('demo-task-1'),
    () => alma.giveBack('demo-task-1'),
    () => asta.assign('demo-task-1', 'member-demo-alpha.member2'),
  ]) {
    heard = Promise.all([next(alma.socket), next(anton.socket)]);
    expect((await move()).status).toBe(200);
    expect(await heard).toEqual(['tasks.changed', 'tasks.changed']);
  }

  // A write that was refused changes nothing, and tells nobody.
  const refusing = silence(alma.socket);
  expect((await alma.write()).status).toBe(403);
  expect((await asta.change(draft.id, { ...clear, state: 'draft' })).status).toBe(409);
  expect((await anton.claim('demo-task-1')).status).toBe(409);
  expect(await refusing).toBe('nothing');

  // Beta's tabs hear of Beta's changes alone.
  const betasLead = await signedIn('beta.lead');
  const birkHears = next(birk.socket);
  const almaHears = silence(alma.socket);
  expect((await betasLead.write({ teamId: 'demo-beta-team-1', playbookId: welcome })).status).toBe(
    201,
  );
  expect(await birkHears).toBe('tasks.changed');
  expect(await almaHears).toBe('nothing');
});

it('opens a tab for an active member from the app’s own page alone, and closes it when they are paused or removed', async () => {
  const alma = await signedIn('alpha.member1');
  const live = '/api/c/alpha/live';
  // No websocket: 426. Another page: 403. Signed out: 401. Beta's address: 404, as everywhere.
  expect((await ask(live, { headers: alma.headers })).status).toBe(426);
  expect(
    (
      await worker.fetch(
        new Request(`${origin}${live}`, {
          headers: { ...alma.headers, Upgrade: 'websocket', Origin: 'https://elsewhere.test' },
        }),
        env,
      )
    ).status,
  ).toBe(403);
  expect((await ask(live, { headers: { Upgrade: 'websocket' } })).status).toBe(401);
  expect(
    (await ask('/api/c/beta/live', { headers: { ...alma.headers, Upgrade: 'websocket' } })).status,
  ).toBe(404);

  const anton = await tabOf('alpha.member2');
  const asta = await signedIn('alpha.lead');
  const revocation = next(anton.socket);
  const ended = new Promise<number>((resolve) => {
    anton.socket.addEventListener('close', ({ code }) => {
      resolve(code);
    });
  });
  const paused = await ask('/api/c/alpha/people/member-demo-alpha.member2', {
    method: 'PATCH',
    headers: asta.headers,
    body: JSON.stringify({ status: 'paused' }),
  });
  expect(paused.status).toBe(200);
  expect(await revocation).toBe('membership.ended');
  expect(await ended).toBe(1000);
  // Paused, they are refused a new tab before any store is reached.
  expect((await ask(live, { headers: { ...anton.headers, Upgrade: 'websocket' } })).status).toBe(
    404,
  );
});

it('refuses, in the store itself, a tab of anybody who is not an active member, whatever the route said', async () => {
  const [alpha] = await chaptersOf(env, 'demo-alpha.lead');
  if (!alpha) throw new Error('The demo data has no Alpha for its lead.');
  const store = chapterStore(env, alpha);
  const tab = (asker?: string) =>
    store.fetch(
      new Request('https://chapter', {
        headers: { Upgrade: 'websocket', ...(asker && { [askerHeader]: asker }) },
      }),
    );
  expect((await tab()).status).toBe(403);
  expect((await tab('demo-beta.lead')).status).toBe(403);
  expect((await tab('nobody')).status).toBe(403);
  expect((await tab('demo-alpha.lead')).status).toBe(101);
});

it('lists the tasks on the board by when each was published, not written, and the chapter’s first three as they were written', async () => {
  // The demo data is published at the reset's moment, so the reset runs on this test's own clock
  // and not the machine's: on the machine's, the days below would one day lie before it.
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-11-26T12:00:00Z'));
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
  const asta = await signedIn('alpha.lead');
  const draft = await written(
    await asta.write({ title: 'Written first, published last', state: 'draft' }),
  );
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-11-27T12:00:00Z'));
  expect((await asta.write({ title: 'Written second, published first' })).status).toBe(201);
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-11-28T12:00:00Z'));
  const published = { ...clear, title: draft.title, state: 'open' as const };
  expect((await asta.change(draft.id, published)).status).toBe(200);

  expect(await asta.titles()).toEqual([
    ...initialBoard,
    'Written second, published first (open)',
    'Written first, published last (open)',
  ]);
});

it('lets the reviewer approve work that was handed in (story 3.5): the task is done and stays its holder’s, the holder is credited its XP and told, the reviewer earns 5 XP for a fast review, and the feed lists it for every member', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  const [alma, anton, asta] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.lead'),
  ];
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  expect((await alma.submit('demo-task-1')).status).toBe(200);
  const [submission] = await submissionsOf('demo-task-1');
  // The reviewer, a day later: within 48 hours.
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-02T09:00:00Z'));
  const approved = await asta.approve('demo-task-1');
  expect(approved.status).toBe(200);
  expect(await written(approved)).toMatchObject({
    state: 'done',
    holder: { id: alpha.member1, name: 'Alma Example' },
    reviewer: null,
    // The work that was reviewed stays with the done task.
    submission: { note: handedIn.note, links: handedIn.links },
    sentBack: null,
    approved: {
      by: { id: alpha.lead, name: 'Asta Example', photo: null },
      xp: 10,
      at: '2026-12-02T09:00:00.000Z',
    },
  });
  expect((await rows())[0]).toMatchObject({ state: 'done', holder_id: alpha.member1 });
  expect(await eventsOf('demo-task-1')).toEqual([
    { member_id: alpha.member1, kind: 'claimed', detail: '' },
    { member_id: alpha.member1, kind: 'submitted', detail: submission?.id },
    { member_id: alpha.lead, kind: 'approved', detail: submission?.id },
  ]);
  // One entry for each award, and never a total: the task's size's XP to whoever did the work (a
  // small task, 10 as every chapter starts), and the fast review's to the reviewer.
  expect(await ledger()).toEqual([
    seededLedger,
    { member_id: alpha.member1, amount: 10, kind: 'task-approved', task_id: 'demo-task-1' },
    { member_id: alpha.lead, amount: 5, kind: 'fast-review', task_id: 'demo-task-1' },
  ]);
  // The holder is told, and nobody else; the reviewer, told of the submission, earned theirs quietly.
  expect((await alma.told()).map(({ kind, task, by }) => [kind, task.id, by])).toEqual([
    ['approved', 'demo-task-1', 'Asta Example'],
  ]);
  expect(await anton.told()).toEqual([]);
  expect((await asta.told()).map(({ kind }) => kind)).toEqual(['submitted']);
  // The feed: every member reads who finished what, for how much, and their own XP alone.
  const entry = {
    kind: 'task',
    id: expect.any(String) as string,
    by: { id: alpha.member1, name: 'Alma Example', photo: null },
    task: { id: 'demo-task-1', title: startingTasks[0] },
    xp: 10,
    at: '2026-12-02T09:00:00.000Z',
  };
  // ...and each one's own awards, with what earned each: nobody's XP stands without its reason.
  const award = (kind: string, xp: number) => ({
    id: expect.any(String) as string,
    kind,
    task: { id: 'demo-task-1', title: startingTasks[0] },
    xp,
    at: '2026-12-02T09:00:00.000Z',
  });
  expect(await alma.feed()).toEqual({
    xp: 10,
    mine: [award('task-approved', 10)],
    items: [entry, seededEntry],
  });
  expect(await asta.feed()).toEqual({
    xp: 5,
    mine: [award('fast-review', 5)],
    items: [entry, seededEntry],
  });
  expect(await anton.feed()).toEqual({ xp: 25, mine: [seededAward], items: [entry, seededEntry] });
  // Done is the end of it: approved again, or sent back, it is moved, and nothing more is written.
  const again = await asta.approve('demo-task-1');
  expect([again.status, await again.json()]).toEqual([409, { refused: 'moved' }]);
  const back = await asta.sendBack('demo-task-1');
  expect([back.status, await back.json()]).toEqual([409, { refused: 'moved' }]);
  expect(await ledger()).toHaveLength(3);
  expect(await alma.told()).toHaveLength(1);
});

it('lets the reviewer send work back with a comment (story 3.5): the task is in progress again in its holder’s hands, the comment stands with it until they hand it in again, the holder is told, and the fast review is credited once for the task', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  const [alma, asta] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  expect((await alma.submit('demo-task-1')).status).toBe(200);
  const before = await rows();
  for (const body of [{}, { comment: '' }, { comment: '   ' }, { comment: 'a'.repeat(601) }, 7]) {
    expect((await asta.sendBack('demo-task-1', body)).status, JSON.stringify(body)).toBe(400);
  }
  expect(await rows()).toEqual(before);
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T10:00:00Z'));
  const sentBack = await asta.sendBack('demo-task-1', { comment: ` ${sentBackWith} ` });
  expect(sentBack.status).toBe(200);
  expect(await written(sentBack)).toMatchObject({
    state: 'in progress',
    holder: { id: alpha.member1 },
    reviewer: { id: alpha.lead },
    submission: null,
    sentBack: { by: 'Asta Example', comment: sentBackWith, at: '2026-12-01T10:00:00.000Z' },
    approved: null,
  });
  expect((await eventsOf('demo-task-1')).at(-1)).toEqual({
    member_id: alpha.lead,
    kind: 'sent-back',
    detail: sentBackWith,
  });
  expect((await alma.told()).map(({ kind, by }) => [kind, by])).toEqual([
    ['sent-back', 'Asta Example'],
  ]);
  expect(await ledger()).toEqual([
    seededLedger,
    { member_id: alpha.lead, amount: 5, kind: 'fast-review', task_id: 'demo-task-1' },
  ]);
  // Sending work back leaves the feed as seeded. The reviewer still sees their own award.
  expect(await alma.feed()).toEqual({ xp: 0, mine: [], items: [seededEntry] });
  expect((await asta.feed()).mine.map(({ kind, xp }) => [kind, xp])).toEqual([['fast-review', 5]]);
  // The holder hands it in again: the newest submission is the task's, and the comment is history.
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T11:00:00Z'));
  const again = await alma.submit('demo-task-1', { ...handedIn, note: 'Added the photos.' });
  expect(await written(again)).toMatchObject({
    state: 'in review',
    submission: { note: 'Added the photos.', at: '2026-12-01T11:00:00.000Z' },
    sentBack: null,
  });
  expect(await submissionsOf('demo-task-1')).toHaveLength(2);
  // Approved then: the holder's XP once, and the reviewer's fast review not a second time.
  expect((await asta.approve('demo-task-1')).status).toBe(200);
  expect(await ledger()).toEqual([
    seededLedger,
    { member_id: alpha.lead, amount: 5, kind: 'fast-review', task_id: 'demo-task-1' },
    { member_id: alpha.member1, amount: 10, kind: 'task-approved', task_id: 'demo-task-1' },
  ]);
  expect((await alma.told()).map(({ kind }) => kind)).toEqual(['approved', 'sent-back']);
});

it('lets nobody review their own work, whatever their role, and nobody but the reviewer or a lead review anybody’s: 403 before anything is written; a task not in review is moved, and one off the board is no task', async () => {
  const [alma, anton, aksel, asta] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.coordinator'),
    await signedIn('alpha.lead'),
  ];
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  expect((await alma.submit('demo-task-1')).status).toBe(200);
  const before = [await rows(), await ledger()];
  // The holder; a member; a coordinator who is neither the team coordinator nor the publisher.
  for (const other of [alma, anton, aksel]) {
    expect((await other.approve('demo-task-1')).status).toBe(403);
    expect((await other.sendBack('demo-task-1')).status).toBe(403);
  }
  // The lead holds a task she published: she is its holder, and reviews nothing of her own.
  const hers = await written(await asta.write());
  expect((await asta.claim(hers.id)).status).toBe(200);
  expect((await asta.submit(hers.id)).status).toBe(200);
  expect((await asta.tasks()).tasks.find(({ id }) => id === hers.id)?.reviewer).toEqual({
    id: alpha.coordinator,
    name: 'Aksel Example',
    photo: null,
  });
  expect((await asta.approve(hers.id)).status).toBe(403);
  expect((await asta.sendBack(hers.id)).status).toBe(403);
  // The team coordinator, a coordinator, reviews it: the rule names him.
  expect((await aksel.approve(hers.id)).status).toBe(200);
  // A task in progress, or open, is nobody's to review yet: a lead finds it moved, a member is
  // refused by role first.
  expect((await alma.claim('demo-task-2')).status).toBe(200);
  const early = await asta.approve('demo-task-2');
  expect([early.status, await early.json()]).toEqual([409, { refused: 'moved' }]);
  const open = await asta.sendBack('demo-task-3');
  expect([open.status, await open.json()]).toEqual([409, { refused: 'moved' }]);
  expect((await anton.approve('demo-task-2')).status).toBe(403);
  // A draft is no task to review, so nobody learns of one by its id.
  const draft = await written(await asta.write({ state: 'draft' }));
  expect((await asta.approve(draft.id)).status).toBe(404);
  expect((await asta.sendBack('no-such-task')).status).toBe(404);
  // Nothing was written by any refusal: Alma's task is as it was, and no XP but Aksel's review.
  expect((await rows())[0]).toMatchObject({ state: 'in review', holder_id: alpha.member1 });
  expect((await ledger()).filter(({ task_id }) => task_id === 'demo-task-1')).toEqual([]);
  expect(before[0]?.[0]).toMatchObject({ state: 'in review' });
  expect(await alma.told()).toEqual([]);
});

it('lets a lead who is not the named reviewer review too, and a publisher only while they still may publish (story 3.5)', async () => {
  const [alma, aksel, asta] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.coordinator'),
    await signedIn('alpha.lead'),
  ];
  const reviewerOf = async (id: string) =>
    (await alma.tasks()).tasks.find((task) => task.id === id)?.reviewer?.id ?? null;
  // Aksel, a coordinator, publishes a task of no team: he reviews what Alma does with it.
  const his = await written(await aksel.write({ teamId: null }));
  expect((await alma.claim(his.id)).status).toBe(200);
  expect(await reviewerOf(his.id)).toBe(alpha.coordinator);
  expect((await alma.submit(his.id)).status).toBe(200);
  // Demoted to member, he may publish nothing, and so reviews nothing by having published: the
  // lead is named in his place, and he is refused.
  const demoted = await ask(`/api/c/alpha/people/${alpha.coordinator}`, {
    method: 'PATCH',
    headers: asta.headers,
    body: JSON.stringify({ role: 'member' }),
  });
  expect(demoted.status).toBe(200);
  expect(await reviewerOf(his.id)).toBe(alpha.lead);
  expect((await aksel.approve(his.id)).status).toBe(403);
  // The Events task names its team coordinator, Aksel, whatever his role; the lead, not named,
  // reviews it all the same.
  expect((await alma.claim('demo-alpha-task-1')).status).toBe(200);
  expect(await reviewerOf('demo-alpha-task-1')).toBe(alpha.coordinator);
  expect((await alma.submit('demo-alpha-task-1')).status).toBe(200);
  expect((await asta.sendBack('demo-alpha-task-1')).status).toBe(200);
  expect((await alma.told()).map(({ kind, by }) => [kind, by])).toEqual([
    ['sent-back', 'Asta Example'],
  ]);
});

it('credits the fast review only within 48 hours of the submission it answers, and the holder’s XP by the chapter’s settings', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  const [alma, asta] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  // A lead sets what a small and a large task earn before any is approved: the first two tasks of
  // the chapter are one of each.
  const settings = await ask('/api/c/alpha/settings', {
    method: 'PATCH',
    headers: asta.headers,
    body: JSON.stringify({ xpSmall: 12, xpLarge: 60 }),
  });
  expect(settings.status).toBe(200);
  for (const id of ['demo-task-1', 'demo-task-2']) {
    expect((await alma.claim(id)).status).toBe(200);
    expect((await alma.submit(id)).status).toBe(200);
  }
  // Exactly 48 hours later: still fast. A second later: not.
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-03T09:00:00Z'));
  expect((await asta.approve('demo-task-1')).status).toBe(200);
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-03T09:00:01Z'));
  expect((await asta.approve('demo-task-2')).status).toBe(200);
  expect(await ledger()).toEqual([
    seededLedger,
    { member_id: alpha.member1, amount: 12, kind: 'task-approved', task_id: 'demo-task-1' },
    { member_id: alpha.lead, amount: 5, kind: 'fast-review', task_id: 'demo-task-1' },
    { member_id: alpha.member1, amount: 60, kind: 'task-approved', task_id: 'demo-task-2' },
  ]);
  expect((await alma.feed()).xp).toBe(72);
  expect((await asta.feed()).xp).toBe(5);
  // The feed, newest first, says what each earned as it was credited.
  expect((await alma.feed()).items.map(({ task, xp }) => [task.id, xp])).toEqual([
    ['demo-task-2', 60],
    ['demo-task-1', 12],
    [finished.id, 25],
  ]);
});

it('lists the tasks in review in the order they were handed in, the oldest first, whatever the order they were published in', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
  const alma = await signedIn('alpha.member1');
  for (const id of ['demo-task-1', 'demo-task-2', 'demo-task-3']) {
    expect((await alma.claim(id)).status).toBe(200);
  }
  // The third task is handed in first, then the first, an hour later.
  expect((await alma.submit('demo-task-3')).status).toBe(200);
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T10:00:00Z'));
  expect((await alma.submit('demo-task-1')).status).toBe(200);
  const inReview = (await alma.tasks()).tasks
    .filter(({ state }) => state === 'in review')
    .map(({ id }) => id);
  expect(inReview).toEqual(['demo-task-3', 'demo-task-1']);
  // The rest of the board keeps its order: by when each was published.
  expect((await alma.titles()).filter((title) => !title.endsWith('(in review)'))).toEqual([
    `${finished.title} (done)`,
    `${startingTasks[1]} (in progress)`,
    `${demoTask} (open)`,
  ]);
});

it('pages chapter news through tied join times and never returns an unpublished event or private session', async () => {
  const { headers } = await signedIn('alpha.member1');
  // Cut the page in the middle of a timestamp shared by members and publications.
  await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) => {
    expect(
      storage.sql
        .exec('SELECT id, kind, title FROM publications WHERE published_at IS NULL ORDER BY id')
        .toArray(),
    ).toEqual([
      { id: 'alpha-draft', kind: 'event', title: 'Draft event proposal' },
      { id: 'alpha-private', kind: 'session', title: 'Private planning notes' },
    ]);
    storage.sql.exec(
      'UPDATE publications SET published_at = (SELECT MAX(created_at) FROM members) WHERE published_at IS NOT NULL',
    );
  });
  const at = '/api/c/alpha/feed';
  const first = feedSchema.parse(await (await ask(at, { headers })).json());
  expect(first.next).toBeTruthy();
  const response = await ask(at + '?before=' + encodeURIComponent(first.next ?? ''), { headers });
  const body: unknown = await response.json();
  const second = feedPageSchema.strict().parse(body);
  const all = [...first.items, ...second.items];
  expect(second.next).toBeNull();
  expect(new Set(all.map((item) => item.id)).size).toBe(all.length);
  expect(all.filter((item) => item.kind === 'member')).toHaveLength(5);
  expect(all.filter((item) => item.kind === 'event' || item.kind === 'session')).toHaveLength(4);
  expect(all.map((item) => item.at)).toEqual(
    all
      .map((item) => item.at)
      .sort()
      .reverse(),
  );
  expect((await ask(at + '?before=unknown', { headers })).status).toBe(400);
  for (const id of ['alpha-private', 'alpha-draft', 'beta-welcome']) {
    expect((await ask(at + '/publications/' + id, { headers })).status).toBe(404);
    expect(all.map((item) => item.id)).not.toContain('publication-' + id);
  }
});

it('keeps cheers unique and comments on visible feed items, and groups only other members’ feedback for each author', async () => {
  const reader = await signedIn('alpha.coordinator');
  const byId = crypto.randomUUID();
  for (const [id, owner] of [
    [seededEntry.id, 'alpha.member2'],
    ['publication-alpha-outline', 'alpha.member1'],
    ['publication-alpha-welcome', 'alpha.lead'],
    ['member-' + alpha.member3, 'alpha.member3'],
  ] as const) {
    const at = '/api/c/alpha/feed/' + id;
    const author = await signedIn(owner);
    const submit = (headers: typeof reader.headers, suffix: string, body: unknown) =>
      ask(at + suffix, { method: 'PUT', headers, body: JSON.stringify(body) });
    for (const who of [author, reader, reader]) {
      expect((await submit(who.headers, '/cheer', { on: true })).status).toBe(200);
    }
    const comment = { id: byId, body: 'Good work.' };
    for (const write of [comment, comment]) {
      expect((await submit(reader.headers, '/comments', write)).status).toBe(200);
    }
    expect(await (await ask(at + '/comments', { headers: author.headers })).json()).toMatchObject([
      { body: comment.body, by: 'Aksel Example' },
    ]);
    const notes = (await author.allNotices()).filter((n) => n.kind === 'feed');
    expect(notes).toMatchObject([{ id: 'feed:' + id, cheers: 1, comments: 1 }]);
    for (const on of [false, false]) {
      expect((await submit(reader.headers, '/cheer', { on })).status).toBe(200);
    }
    expect((await author.allNotices()).filter((n) => n.kind === 'feed')).toMatchObject([
      { id: 'feed:' + id, cheers: 0, comments: 1 },
    ]);
    expect(await reader.told()).toEqual([]);
  }
  for (const id of [
    'publication-alpha-private',
    'publication-alpha-draft',
    'publication-beta-welcome',
    'task-demo-task-1',
  ]) {
    const at = '/api/c/alpha/feed/' + id;
    for (const [path, method, body] of [
      ['/comments', 'GET', undefined],
      ['/comments', 'PUT', JSON.stringify({ id: byId, body: 'Private.' })],
      ['/cheer', 'PUT', JSON.stringify({ on: true })],
    ] as const) {
      expect(
        (await ask(at + path, { headers: reader.headers, method, ...(body && { body }) })).status,
      ).toBe(404);
    }
  }
});

it('binds a hand-in to its original member and keeps the holder submission flow', async () => {
  const holder = await signedIn('alpha.member1');
  const id = 'demo-task-1';
  expect((await holder.claim(id)).status).toBe(200);
  const submit = (expected: string) =>
    ask('/api/c/alpha/tasks/' + id + '/submit', {
      method: 'POST',
      headers: { ...holder.headers, 'X-Expected-Member': expected },
      body: JSON.stringify(handedIn),
    });
  expect((await submit('member-no-longer-current')).status).toBe(412);
  expect(await submissionsOf(id)).toHaveLength(0);
  expect((await holder.task(id))?.state).toBe('in progress');
  expect((await submit(alpha.member1)).status).toBe(200);
  expect(await submissionsOf(id)).toHaveLength(1);
});

it('checks the initiating member before every board transition', async () => {
  const lead = await signedIn('alpha.lead');
  for (const [move, body] of [
    ['claim', {}],
    ['assign', { member: alpha.member1 }],
    ['give-back', { reason: 'Time' }],
    ['approve', {}],
    ['send-back', { comment: 'Add the date.' }],
    ['submit', handedIn],
    ['still-on-it', {}],
    ['snooze', {}],
  ] as const) {
    const response = await ask('/api/c/alpha/tasks/missing-task/' + move, {
      headers: { ...lead.headers, 'X-Expected-Member': 'a-former-member' },
      method: 'POST',
      body: JSON.stringify(body),
    });
    expect(response.status, move).toBe(412);
  }
});

it('binds the feed and older pages to a verified reader', async () => {
  const reader = await signedIn('alpha.member1');
  for (const expected of [alpha.member1, 'a-former-member']) {
    for (const query of ['', '?before=123%7Csaved']) {
      const response = await ask('/api/c/alpha/feed' + query, {
        headers: { ...reader.headers, 'X-Expected-Member': expected },
      });
      expect(response.status).toBe(expected === alpha.member1 ? 200 : 412);
      expect(response.headers.get('Set-Cookie')).toBeNull();
    }
  }
});

it('checks the member before reading or updating feedback on a feed item', async () => {
  const reader = await signedIn('alpha.member1');
  const headers = { ...reader.headers, 'X-Expected-Member': 'a-former-member' };
  for (const [path, method, body] of [
    ['comments', 'GET', undefined],
    ['comments', 'PUT', { id: crypto.randomUUID(), body: 'The room was ready.' }],
    ['cheer', 'PUT', { on: true }],
  ] as const) {
    const response = await ask('/api/c/alpha/feed/missing-item/' + path, {
      headers,
      method,
      ...(body && { body: JSON.stringify(body) }),
    });
    expect(response.status, method + ' ' + path).toBe(412);
  }
});

it('checks the expected member for task and guide resources before selecting or marking them', async () => {
  const reader = await signedIn('alpha.member1');
  const path = '/api/c/alpha';
  const me = await (
    await ask(path + '/me', { headers: reader.headers })
  ).json<{ member: { id: string } }>();
  const task = (await reader.tasks()).tasks[0];
  if (!task) throw new Error('No seeded task');
  for (const [resource, method, status] of [
    ['/tasks', 'GET', 200],
    ['/tasks/' + task.id + '/activity', 'GET', 200],
    ['/playbooks', 'GET', 200],
    ['/playbooks/demo-alpha-meetup/suggestions', 'GET', 200],
    ['/playbooks/demo-alpha-meetup/read', 'POST', 204],
  ] as const) {
    const read = (expected: string) =>
      ask(path + resource, {
        method,
        headers: { ...reader.headers, 'X-Expected-Member': expected },
      });
    expect((await read(me.member.id)).status).toBe(status);
    const denied = await read('other-demo-member');
    expect(denied.status).toBe(412);
    expect(await denied.text()).toBe('');
  }
});
