import {
  chapterContentsSchema,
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
  return {
    headers,
    tasks,
    titles: async () => (await tasks()).tasks.map(({ title, state }) => `${title} (${state})`),
    write: (task: Partial<NewTask> = {}) => send('', 'POST', { ...clear, ...task }),
    change: (id: string, change: TaskChange | Record<string, unknown>) =>
      send(`/${id}`, 'PUT', change),
  };
}
const written = async (answer: Response) => taskSchema.parse(await answer.json());
// The demo data's own task in Alpha, beside the three every chapter starts with.
const demoTask = 'Book a room for the winter meetup';
const open = [...startingTasks, demoTask].map((title) => `${title} (open)`);

/** What Alpha's store keeps of its tasks, read from its own table. */
const rows = () =>
  runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) =>
    storage.sql
      .exec<Record<string, string | number | null>>('SELECT * FROM tasks ORDER BY rowid')
      .toArray(),
  );

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM sessions');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('tells every member the tasks a chapter starts with, each a clear task on the board, and what a task is written with', async () => {
  for (const person of ['alpha.lead', 'alpha.coordinator', 'alpha.member1']) {
    const { tasks, teams, playbooks, xp, timeZone } = await (await signedIn(person)).tasks();
    expect(tasks.map(({ title }) => title)).toEqual([...startingTasks, demoTask]);
    for (const task of tasks.slice(0, 3)) {
      expect(task).toMatchObject({ state: 'open', example: true, suggestedBy: null });
      expect([task.why, task.done].every((words) => words.length > 20)).toBe(true);
    }
    expect(teams).toEqual([
      { id: events, name: 'Events' },
      { id: 'demo-alpha-team-2', name: 'Partnerships' },
    ]);
    expect(playbooks).toEqual([{ id: welcome, title: 'Welcome to your chapter workspace' }]);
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
    ...open,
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
  expect(await agnes.titles()).toEqual([...open, 'Hers (suggested)']);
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
  expect(await asta.titles()).toEqual([...open, 'A draft (draft)']);
  expect(await aksel.titles()).toEqual([...open, 'A draft (draft)']);
  expect(await alma.titles()).toEqual(open);
  const contents = await ask('/api/c/alpha/contents', { headers: alma.headers });
  const listed = chapterContentsSchema.parse(await contents.json()).tasks;
  expect(listed.map(({ title }) => title).sort()).toEqual([...startingTasks, demoTask].sort());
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
  expect(await alma.titles()).toEqual([...open, 'Published (open)']);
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

  expect(await alma.titles()).toEqual([...open, 'A quiz night (suggested)']);
  expect(await aksel.titles()).toEqual([...open, 'A quiz night (suggested)']);
  expect(await anton.titles()).toEqual(open);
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
  expect(await alma.titles()).toEqual([...open, 'A quiz night (open)', 'Stickers (declined)']);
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
  expect(await (await signedIn('alpha.member1')).titles()).toEqual(open);
});

it('loads the demo data again over tasks that name a team, a playbook and the member who suggested them', async () => {
  const [alma, asta] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  expect((await alma.write({ state: 'suggested' })).status).toBe(201);
  expect((await asta.write()).status).toBe(201);

  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);

  expect(await asta.titles()).toEqual(open);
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

  // A write that was refused changes nothing, and tells nobody.
  const refusing = silence(alma.socket);
  expect((await alma.write()).status).toBe(403);
  expect((await asta.change(draft.id, { ...clear, state: 'draft' })).status).toBe(409);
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
  const ended = next(anton.socket);
  const paused = await ask('/api/c/alpha/people/member-demo-alpha.member2', {
    method: 'PATCH',
    headers: asta.headers,
    body: JSON.stringify({ status: 'paused' }),
  });
  expect(paused.status).toBe(200);
  expect(await ended).toBe('closed 1000');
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
    ...open,
    'Written second, published first (open)',
    'Written first, published last (open)',
  ]);
});
