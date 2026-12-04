import {
  activitySchema,
  commentEntrySchema,
  notificationsSchema,
  tasksSchema,
} from '@nucleate/shared';
import { chapterSettingsSchema } from '@nucleate/shared/settings-history';
import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

// The discussion of a task (story 3.6): comments, mentions and the activity they stand in.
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

/** Alpha's people by the id of their row in the chapter, and one of the tasks every chapter starts with. */
const alpha = {
  lead: 'member-demo-alpha.lead',
  coordinator: 'member-demo-alpha.coordinator',
  member1: 'member-demo-alpha.member1',
  member2: 'member-demo-alpha.member2',
  member3: 'member-demo-alpha.member3',
};
const task = 'demo-task-1';
const startingTasks = ['Write a welcome post for new members'];
const at = (path: string, chapter = 'alpha') => `/api/c/${chapter}/tasks/${task}${path}`;
const mention = (id: string) => `@[${id}]`;

/** A browser signed in through the demo door, and what it asks of a task's discussion. */
async function signedIn(person: string, chapter = person.split('.')[0]) {
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST' });
  const headers = { Cookie: cookieOf(door) };
  const send = (path: string, method: string, body?: unknown) =>
    ask(at(path, chapter), {
      method,
      headers,
      body: body === undefined ? null : JSON.stringify(body),
    });
  return {
    headers,
    comment: (body: unknown, taskId = task) =>
      ask(`/api/c/${chapter}/tasks/${taskId}/comments`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      }),
    change: (comment: string, body: unknown) => send(`/comments/${comment}`, 'PUT', body),
    remove: (comment: string) => send(`/comments/${comment}`, 'DELETE'),
    /** The task's activity, in order, as this person is told it. */
    activity: async () => {
      const answer = await send('/activity', 'GET');
      expect(answer.status).toBe(200);
      return activitySchema.parse(await answer.json()).activity;
    },
    /** What happened to the task and what was said, in order, as a short line each. */
    lines: async function () {
      return (await this.activity()).map((entry) =>
        entry.kind === 'comment'
          ? `${entry.by.name}: ${entry.body}`
          : `${entry.kind} by ${entry.by.name}`,
      );
    },
    /** What this person has been told, oldest first, as kind and who. */
    told: async () => {
      const answer = await ask(`/api/c/${chapter}/notifications`, { headers });
      return notificationsSchema
        .parse(await answer.json())
        .notifications.map((n) =>
          'subject' in n ? [n.kind, n.subject.id] : [n.kind, n.by, n.task.id],
        )
        .reverse();
    },
    move: (way: string, body: unknown = {}) => send(`/${way}`, 'POST', body),
    /** The chapter's history, newest first, as a lead reads it with the settings. */
    history: async () => {
      const answer = await ask(`/api/c/${chapter}/settings`, { headers });
      expect(answer.status).toBe(200);
      return chapterSettingsSchema.parse(await answer.json()).history;
    },
  };
}
const kept = async (answer: Response) => commentEntrySchema.parse(await answer.json());
/** The comments Alpha's store keeps of the task, read from its own table. */
const rows = () =>
  runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) =>
    storage.sql
      .exec<Record<string, string | number | null>>(
        'SELECT member_id, body, edited_at FROM comments WHERE task_id = ? ORDER BY rowid',
        task,
      )
      .toArray(),
  );

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM sessions');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T09:00:00Z'));
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('lets any member comment on a task on the board, with a mention kept as the member’s id and shown as their name; whoever is mentioned is told, the author and everybody else not', async () => {
  const [alma, asta, anton] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.lead'),
    await signedIn('alpha.member2'),
  ];
  const said = `Thanks ${mention(alpha.lead)}, can you book the hall? ${mention(alpha.member1)} too.`;
  const added = await alma.comment({ body: ` ${said} ` });
  expect(added.status).toBe(201);
  expect(await kept(added)).toEqual({
    kind: 'comment',
    id: expect.any(String) as string,
    by: { id: alpha.member1, name: 'Alma Example', photo: null },
    at: '2026-12-01T09:00:00.000Z',
    body: said,
    mentions: [
      { id: alpha.lead, name: 'Asta Example' },
      { id: alpha.member1, name: 'Alma Example' },
    ],
    editedAt: null,
  });
  // Every member reads it, in the task's activity, with the words as written.
  for (const who of [alma, asta, anton]) {
    expect(await who.lines()).toEqual([`Alma Example: ${said}`]);
  }
  // Asta is told, once; Alma mentioned herself and is told nothing; Anton was not mentioned.
  expect(await asta.told()).toEqual([['mentioned', 'Alma Example', task]]);
  expect(await alma.told()).toEqual([]);
  expect(await anton.told()).toEqual([]);
  // A comment is plain words: what is not a comment is refused before any store is.
  for (const body of [{}, { body: '' }, { body: '   ' }, { body: 'a'.repeat(601) }, 7, 'x']) {
    expect((await alma.comment(body)).status, JSON.stringify(body)).toBe(400);
  }
  expect(await rows()).toHaveLength(1);
});

it('refuses a mention of anybody who is not a member here who can open the chapter and has said their name, and writes nothing', async () => {
  const [alma, asta] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  const paused = await ask(`/api/c/alpha/people/${alpha.member3}`, {
    method: 'PATCH',
    headers: asta.headers,
    body: JSON.stringify({ status: 'paused' }),
  });
  expect(paused.status).toBe(200);
  for (const id of ['nobody', 'member-demo-beta.member1', alpha.member3]) {
    const refused = await alma.comment({ body: `Hi ${mention(id)}` });
    expect([refused.status, await refused.json()], id).toEqual([409, { refused: 'noMember' }]);
  }
  expect(await rows()).toEqual([]);
  expect(await asta.told()).toEqual([]);
});

it('discusses tasks on the board alone: a draft or a suggestion is no task to a comment or to the activity, 404, as to a move', async () => {
  const [alma, asta] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  const draft = await ask('/api/c/alpha/tasks', {
    method: 'POST',
    headers: asta.headers,
    body: JSON.stringify({
      ...{ title: 'A draft', why: '', done: '', teamId: null, size: 'small', due: null },
      ...{ playbookId: null, state: 'draft' },
    }),
  });
  const { id } = await draft.json<{ id: string }>();
  expect((await asta.comment({ body: 'Not yet.' }, id)).status).toBe(404);
  expect((await alma.comment({ body: 'Not yet.' }, id)).status).toBe(404);
  expect((await ask(`/api/c/alpha/tasks/${id}/activity`, { headers: asta.headers })).status).toBe(
    404,
  );
  expect((await ask('/api/c/alpha/tasks/nowhere/activity', { headers: asta.headers })).status).toBe(
    404,
  );
});

it('lets the author alone edit a comment, which is then marked, with no earlier wording kept, and tells only whoever is newly mentioned; a lead may not', async () => {
  const [alma, asta, anton, aksel] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.lead'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.coordinator'),
  ];
  const { id } = await kept(await alma.comment({ body: `Hi ${mention(alpha.lead)}` }));
  for (const who of [asta, anton, aksel]) {
    expect((await who.change(id, { body: 'Changed by somebody else.' })).status).toBe(403);
  }
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T10:00:00Z'));
  const changed = await alma.change(id, {
    body: `Hi ${mention(alpha.lead)} and ${mention(alpha.member2)}`,
  });
  expect(changed.status).toBe(200);
  expect(await kept(changed)).toMatchObject({
    id,
    body: `Hi ${mention(alpha.lead)} and ${mention(alpha.member2)}`,
    at: '2026-12-01T09:00:00.000Z',
    editedAt: '2026-12-01T10:00:00.000Z',
    mentions: [
      { id: alpha.lead, name: 'Asta Example' },
      { id: alpha.member2, name: 'Anton Example' },
    ],
  });
  expect(await rows()).toEqual([
    {
      member_id: alpha.member1,
      body: `Hi ${mention(alpha.lead)} and ${mention(alpha.member2)}`,
      edited_at: Date.parse('2026-12-01T10:00:00Z'),
    },
  ]);
  // Asta was told the first time and not again; Anton is told now.
  expect(await asta.told()).toEqual([['mentioned', 'Alma Example', task]]);
  expect(await anton.told()).toEqual([['mentioned', 'Alma Example', task]]);
  // What is no comment is refused as at first; a mention of nobody too; a comment that is gone is 404.
  expect((await alma.change(id, { body: '' })).status).toBe(400);
  const nobody = await alma.change(id, { body: `Hi ${mention('nobody')}` });
  expect([nobody.status, await nobody.json()]).toEqual([409, { refused: 'noMember' }]);
  expect((await alma.change('nowhere', { body: 'Hi' })).status).toBe(404);
  expect((await rows())[0]?.body).toBe(`Hi ${mention(alpha.lead)} and ${mention(alpha.member2)}`);
});

it('lets the author delete a comment, which is then gone and listed nowhere; a coordinator or a member may not delete another’s', async () => {
  const [alma, asta, anton, aksel] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.lead'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.coordinator'),
  ];
  const { id } = await kept(await alma.comment({ body: 'Who takes this one?' }));
  const { id: astas } = await kept(await asta.comment({ body: 'I can.' }));
  expect((await anton.remove(id)).status).toBe(403);
  expect((await aksel.remove(id)).status).toBe(403);
  expect((await alma.remove(astas)).status).toBe(403);
  expect(await rows()).toHaveLength(2);
  expect((await alma.remove(id)).status).toBe(204);
  expect(await rows()).toEqual([{ member_id: alpha.lead, body: 'I can.', edited_at: null }]);
  expect(await anton.lines()).toEqual(['Asta Example: I can.']);
  // One's own deletion is nobody's business: the history lists nothing.
  expect(await asta.history()).toEqual([]);
  // Gone is gone: deleted or changed again, it is no comment here.
  expect((await alma.remove(id)).status).toBe(404);
  expect((await alma.change(id, { body: 'Back?' })).status).toBe(404);
});

it('lets a lead delete another member’s comment, never edit it, and lists the deletion in the chapter’s history with the author and the task (answer A40)', async () => {
  const [alma, asta] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  const { id } = await kept(await alma.comment({ body: 'Something that should not stand.' }));
  expect((await asta.change(id, { body: 'Reworded by a lead.' })).status).toBe(403);
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-01T10:00:00Z'));
  expect((await asta.remove(id)).status).toBe(204);
  expect(await rows()).toEqual([]);
  expect(await asta.history()).toEqual([
    {
      id: expect.any(String) as string,
      by: 'Asta Example',
      at: '2026-12-01T10:00:00.000Z',
      kind: 'comment-deleted',
      author: 'Alma Example',
      task: { id: task, title: startingTasks[0] },
    },
  ]);
  // The history is a lead's: a member reads nothing of it, as before.
  expect((await ask('/api/c/alpha/settings', { headers: alma.headers })).status).toBe(403);
  // A setting changed after it stands before it, newest first, with its own words.
  const renamed = await ask('/api/c/alpha/settings', {
    method: 'PATCH',
    headers: asta.headers,
    body: JSON.stringify({ accent: 'purple' }),
  });
  expect(renamed.status).toBe(200);
  expect(
    (await asta.history()).map((entry) => ('setting' in entry ? entry.setting : entry.kind)),
  ).toEqual(['accent', 'comment-deleted']);
});

it('tells the activity in the order it happened, events and comments together: a send-back keeps its comment after the task is given on to somebody else, and an assignment names the new holder', async () => {
  const [alma, asta, anton] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.lead'),
    await signedIn('alpha.member2'),
  ];
  const minute = (at: number) =>
    vi
      .spyOn(clock, 'now')
      .mockReturnValue(new Date(`2026-12-01T09:${String(at).padStart(2, '0')}:00Z`));
  expect((await alma.move('claim')).status).toBe(200);
  minute(1);
  expect((await alma.comment({ body: 'Starting now.' })).status).toBe(201);
  minute(2);
  const handedIn = { note: 'Booked the hall.', links: ['https://example.com/hall'] };
  expect((await alma.move('submit', handedIn)).status).toBe(200);
  minute(3);
  expect((await asta.move('send-back', { comment: 'Add the photos.' })).status).toBe(200);
  minute(4);
  expect((await alma.move('give-back', { reason: 'No time this week.' })).status).toBe(200);
  minute(5);
  expect((await asta.move('assign', { member: alpha.member2 })).status).toBe(200);
  minute(6);
  expect((await anton.comment({ body: 'On it.' })).status).toBe(201);

  const activity = await anton.activity();
  expect(activity.map((entry) => entry.at)).toEqual(
    [0, 1, 2, 3, 4, 5, 6].map((at) => `2026-12-01T09:0${at}:00.000Z`),
  );
  expect(
    activity.map((entry) =>
      entry.kind === 'comment'
        ? ['comment', entry.by.name, entry.body]
        : [entry.kind, entry.by.name, entry.detail],
    ),
  ).toEqual([
    ['claimed', 'Alma Example', ''],
    ['comment', 'Alma Example', 'Starting now.'],
    // A submission's id says nothing to a reader: the newest submission is told with the task.
    ['submitted', 'Alma Example', ''],
    // The comment it was sent back with stays here, also once the task is somebody else's.
    ['sent-back', 'Asta Example', 'Add the photos.'],
    ['given-back', 'Alma Example', 'No time this week.'],
    ['assigned', 'Asta Example', 'Anton Example'],
    ['comment', 'Anton Example', 'On it.'],
  ]);
  // The task itself no longer tells the send-back, since its newest event is not it (story 3.5):
  // the activity is where the new holder reads what was asked.
  const tasks = tasksSchema.parse(
    await (await ask('/api/c/alpha/tasks', { headers: anton.headers })).json(),
  );
  expect(tasks.tasks.find(({ id }) => id === task)).toMatchObject({
    state: 'in progress',
    holder: { id: alpha.member2 },
    sentBack: null,
  });
});

it('tells the open tabs of the chapter that the task changed when a comment is written, changed or deleted, and no tab of another chapter', async () => {
  const tabOf = async (person: string, chapter = person.split('.')[0]) => {
    const who = await signedIn(person, chapter);
    const opened = await ask(`/api/c/${chapter}/live`, {
      headers: { ...who.headers, Upgrade: 'websocket' },
    });
    expect(opened.status).toBe(101);
    const socket = opened.webSocket;
    if (!socket) throw new Error('The live route opened no websocket.');
    socket.accept();
    return { ...who, socket };
  };
  const next = (socket: WebSocket) =>
    new Promise<string>((resolve) => {
      socket.addEventListener('message', (event) => {
        resolve(String(event.data));
      });
    });
  const silence = (socket: WebSocket) =>
    Promise.race([
      next(socket),
      new Promise<string>((resolve) => {
        setTimeout(() => {
          resolve('nothing');
        }, 300);
      }),
    ]);
  const [anton, birk, alma] = [
    await tabOf('alpha.member2'),
    await tabOf('beta.member1'),
    await signedIn('alpha.member1'),
  ];
  let heard = next(anton.socket);
  const { id } = await kept(await alma.comment({ body: 'Who takes this one?' }));
  expect(await heard).toBe('tasks.changed');
  heard = next(anton.socket);
  expect((await alma.change(id, { body: 'Who takes this?' })).status).toBe(200);
  expect(await heard).toBe('tasks.changed');
  heard = next(anton.socket);
  expect((await alma.remove(id)).status).toBe(204);
  expect(await heard).toBe('tasks.changed');
  expect(await silence(birk.socket)).toBe('nothing');
  // A comment that was refused tells nobody anything.
  const quiet = silence(anton.socket);
  expect((await alma.comment({ body: `Hi ${mention('nobody')}` })).status).toBe(409);
  expect(await quiet).toBe('nothing');
});

it('binds comment changes to the member who opened the editor', async () => {
  const original = await signedIn('alpha.member1');
  const send = (method: string, path: string, expected: string) =>
    ask(at('/comments' + path), {
      method,
      headers: { ...original.headers, 'X-Expected-Member': expected },
      ...(method !== 'DELETE' && {
        body: JSON.stringify({ body: 'Ready for the welcome shift.' }),
      }),
    });
  expect((await send('POST', '', alpha.member2)).status).toBe(412);
  expect(await rows()).toHaveLength(0);
  const added = await send('POST', '', alpha.member1);
  expect(added.status).toBe(201);
  const path = '/' + (await kept(added)).id;
  for (const method of ['PUT', 'DELETE']) {
    expect((await send(method, path, alpha.member2)).status).toBe(412);
  }
  expect(await rows()).toHaveLength(1);
  expect((await send('PUT', path, alpha.member1)).status).toBe(200);
  expect((await send('DELETE', path, alpha.member1)).status).toBe(204);
});
