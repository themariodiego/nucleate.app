import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { expect, it, vi } from 'vitest';
import { chapterStore, type ChapterStore } from './chapter-store';

// Storage is shared by the tests of one file, so every test makes a chapter of its own.
const newChapter = () => chapterStore(env, crypto.randomUUID());

const member = (name: string) => ({
  id: crypto.randomUUID(),
  userId: crypto.randomUUID(),
  name,
  role: 'member' as const,
  createdAt: new Date('2026-11-19T12:00:00Z'),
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
  await chapter.replaceMembers([member('Asta Example')]);
  const first = await wake(chapter);
  expect(first.schema.map((entry) => entry.name)).toContain('members');
  expect(first.applied).toHaveLength(1);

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

    await chapter.replaceMembers([member(name)]);

    expect(await chapter.listMembers()).toMatchObject([{ name }]);
  },
);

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
