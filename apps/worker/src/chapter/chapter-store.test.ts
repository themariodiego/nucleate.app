import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { expect, it, vi } from 'vitest';
import { chapterStore, ChapterStore } from './chapter-store';

// Storage is shared by the tests of one file, so every test makes a chapter of its own.
const newChapter = () => chapterStore(env, crypto.randomUUID());

const now = new Date('2026-11-19T12:00:00Z');
const lead = { userId: 'user-lead', email: 'gamma.lead@nucleate.test' };
const member = (name: string) => ({
  id: crypto.randomUUID(),
  userId: crypto.randomUUID(),
  name,
  role: 'member' as const,
  createdAt: now,
});

function wake(chapter: DurableObjectStub<ChapterStore>) {
  return runInDurableObject(chapter, (instance: ChapterStore, state) => ({
    instance,
    schema: state.storage.sql.exec('SELECT name, sql FROM sqlite_schema ORDER BY name').toArray(),
    applied: state.storage.sql.exec('SELECT created_at FROM __drizzle_migrations').toArray(),
  }));
}

it('migrates when it wakes, and a second wake changes nothing', async () => {
  const chapter = newChapter();
  await chapter.loadDemo([member('Asta Example')], now);
  const first = await wake(chapter);
  expect(first.schema.map((entry) => entry.name)).toContain('members');
  expect(first.applied).toHaveLength(2);

  await evictDurableObject(chapter);
  const second = await wake(chapter);

  expect(second.instance).not.toBe(first.instance);
  expect(second.schema).toEqual(first.schema);
  expect(second.applied).toEqual(first.applied);
  expect(await chapter.listMembers()).toMatchObject([{ name: 'Asta Example' }]);
});

it.each(['Alma Example', 'Birk Sample'])(
  'starts each test in an empty chapter: %s',
  async (name) => {
    const chapter = newChapter();
    expect(await chapter.listMembers()).toEqual([]);

    await chapter.loadDemo([member(name)], now);

    expect(await chapter.listMembers()).toMatchObject([{ name }]);
  },
);

it('starts a chapter once: a welcome playbook, an onboarding checklist, three example tasks, and its first lead invited', async () => {
  const chapter = newChapter();
  expect(await chapter.start(lead.email, now)).toBe(true);
  expect(await chapter.start('another@nucleate.test', now)).toBe(false);

  // Nobody reads it before the lead has joined, and nobody joins who was not invited.
  expect(await chapter.contentsFor(lead.userId)).toBeUndefined();
  expect(await chapter.join({ userId: 'user-other', email: 'other@nucleate.test' }, now)).toBe(
    false,
  );
  expect([await chapter.join(lead, now), await chapter.join(lead, now)]).toEqual([true, true]);

  expect(await chapter.listMembers()).toMatchObject([{ userId: lead.userId, role: 'lead' }]);
  expect(await chapter.memberOf(lead.userId)).toEqual({ name: lead.email, role: 'lead' });
  const contents = await chapter.contentsFor(lead.userId);
  expect(contents?.playbooks).toEqual([{ title: 'Welcome to your chapter workspace' }]);
  expect(contents?.onboardingSteps.map(({ title }) => title)).toEqual([
    'Complete your profile',
    'Read the welcome playbook',
    'Join a team',
    'Claim a first task',
    'Connect Claude',
  ]);
  expect(contents?.tasks.map(({ example }) => example)).toEqual([true, true, true]);
  expect(await chapter.contentsFor('user-other')).toBeUndefined();
});

/** How many rows a chapter's store holds, in every table of the app's own. */
const rowsIn = (chapter: DurableObjectStub<ChapterStore>) =>
  runInDurableObject(chapter, (_: ChapterStore, { storage: { sql } }) => {
    const ours = `SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE '\\_%' ESCAPE '\\'`;
    const count = ({ name }: { name: string }) =>
      sql.exec(`SELECT * FROM ${name}`).toArray().length;
    return sql.exec<{ name: string }>(ours).toArray().map(count);
  });

it('takes back a chapter that nobody has joined, whole, and never one that has a member', async () => {
  const [unjoined, joined] = [newChapter(), newChapter()];
  for (const chapter of [unjoined, joined]) await chapter.start(lead.email, now);
  await joined.join(lead, now);
  const before = await rowsIn(joined);

  expect(await unjoined.abandon()).toBe(true);
  expect(await rowsIn(unjoined)).toEqual([0, 0, 0, 0, 0]);
  expect(await unjoined.join(lead, now)).toBe(false);
  expect(await joined.abandon()).toBe(false);
  expect(await rowsIn(joined)).toEqual(before);
});

it('has no way to swap a chapter’s people but the demo data’s, in the local app and the preview', async () => {
  expect(Object.getOwnPropertyNames(ChapterStore.prototype)).not.toContain('replaceMembers');
  const chapter = newChapter();
  await chapter.start(lead.email, now);
  await chapter.join(lead, now);

  for (const ENVIRONMENT of ['production', '', undefined]) {
    const elsewhere = { ...env, ENVIRONMENT } as Env;
    const swapped = runInDurableObject(chapter, (_: ChapterStore, state) => {
      new ChapterStore(state, elsewhere).loadDemo([member('Asta Example')], now);
    });
    await expect(swapped, String(ENVIRONMENT)).rejects.toThrow('local app and the preview');
  }
  expect(await chapter.listMembers()).toMatchObject([{ userId: lead.userId }]);

  await chapter.loadDemo([member('Asta Example')], now);
  expect(await chapter.listMembers()).toMatchObject([{ name: 'Asta Example' }]);
  expect((await chapter.contentsFor(lead.userId)) ?? 'gone').toBe('gone');
});

it('finds text with FTS5 in the chapter store', async () => {
  const titles = await runInDurableObject(newChapter(), (_: ChapterStore, { storage }) => {
    storage.sql.exec('CREATE VIRTUAL TABLE notes USING fts5(title, body)');
    storage.sql.exec(
      `INSERT INTO notes VALUES ('Welcome', 'How a chapter nucleates'), ('Events', 'Book the room early')`,
    );
    return storage.sql.exec(`SELECT title FROM notes WHERE notes MATCH 'nucleat*'`).toArray();
  });

  expect(titles).toEqual([{ title: 'Welcome' }]);
});

async function openSocket(chapter: DurableObjectStub<ChapterStore>): Promise<WebSocket> {
  const { webSocket } = await chapter.fetch('https://chapter', {
    headers: { Upgrade: 'websocket' },
  });
  if (!webSocket) throw new Error('The chapter store did not open a websocket.');
  webSocket.accept();
  return webSocket;
}

const nextMessage = (socket: WebSocket) =>
  new Promise<unknown>((resolve) => {
    socket.addEventListener('message', (event) => {
      resolve(event.data);
    });
  });

it('broadcasts to every socket of a chapter, and answers a ping without waking', async () => {
  const chapter = newChapter();
  const sockets = [await openSocket(chapter), await openSocket(chapter)];

  let received = Promise.all(sockets.map(nextMessage));
  await chapter.broadcast('members.changed');
  expect(await received).toEqual(['members.changed', 'members.changed']);

  await evictDurableObject(chapter);
  const pong = Promise.all(sockets.map(nextMessage));
  for (const socket of sockets) socket.send('ping');
  expect(await pong).toEqual(['pong', 'pong']);
  await expect(evictDurableObject(chapter)).rejects.toThrow();

  received = Promise.all(sockets.map(nextMessage));
  await chapter.broadcast('still here');
  expect(await received).toEqual(['still here', 'still here']);
});

it.each(['preview', 'production', undefined])(
  'keeps a chapter’s store in the EU where the environment is %j, and asks the local runtime for no jurisdiction',
  (ENVIRONMENT) => {
    const stub = {} as DurableObjectStub<ChapterStore>;
    const inTheEu = { getByName: vi.fn(() => stub) };
    const stores = { jurisdiction: vi.fn(() => inTheEu), getByName: vi.fn(() => stub) };
    const CHAPTER = stores as unknown as Env['CHAPTER'];

    const running = { ...env, CHAPTER };
    if (ENVIRONMENT === undefined) delete running.ENVIRONMENT;
    else running.ENVIRONMENT = ENVIRONMENT;

    expect(chapterStore(running, 'demo-alpha')).toBe(stub);
    expect(stores.jurisdiction.mock.calls).toEqual([['eu']]);
    expect(inTheEu.getByName.mock.calls).toEqual([['demo-alpha']]);
    expect(stores.getByName).not.toHaveBeenCalled();

    chapterStore({ ...env, ENVIRONMENT: 'local', CHAPTER }, 'demo-alpha');
    expect(stores.jurisdiction).toHaveBeenCalledTimes(1);
    expect(stores.getByName.mock.calls).toEqual([['demo-alpha']]);
  },
);
