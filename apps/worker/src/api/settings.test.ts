import {
  liveEvents,
  meSchema,
  sessionSchema,
  startingSettings,
  type SettingsChange,
  type HistoryEntry,
} from '@nucleate/shared';
import { chapterSettingsSchema } from '@nucleate/shared/settings-history';
import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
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
/** The settings' changes among a history, which since story 3.6 lists comments a lead deleted too. */
const settingsIn = (history: HistoryEntry[]) =>
  history.flatMap((entry) => ('setting' in entry ? [entry] : []));
const memberId = (person: string) => `member-demo-${person}`;

/** A browser signed in as a demo person, and what it asks of its chapter's settings. */
async function signedIn(person: string, chapter = person.split('.')[0]) {
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST' });
  const headers = { Cookie: cookieOf(door) };
  const at = `/api/c/${chapter}`;
  const send = (path: string, method: string, body: unknown) =>
    ask(at + path, { method, headers, body: JSON.stringify(body) });
  return {
    headers,
    read: () => ask(`${at}/settings`, { headers }),
    settings: async () =>
      chapterSettingsSchema.parse(await (await ask(`${at}/settings`, { headers })).json()),
    change: (body: unknown) => send('/settings', 'PATCH', body),
    changeMember: (person: string, body: unknown) =>
      send(`/people/${memberId(person)}`, 'PATCH', body),
    me: async () => meSchema.parse(await (await ask(`${at}/me`, { headers })).json()),
  };
}
const changed = async (answer: Response) => {
  expect(answer.status).toBe(200);
  return chapterSettingsSchema.parse(await answer.json());
};
const alphaInDirectory = () =>
  env.DIRECTORY.prepare("SELECT slug, name FROM chapters WHERE id = 'demo-alpha'").first();

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM sessions');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('shows a lead the settings a chapter starts with, under the name it was started by, and no history', async () => {
  const asta = await signedIn('alpha.lead');
  const answer = await asta.read();
  expect(answer.status).toBe(200);
  expect(await answer.json()).toStrictEqual({
    settings: { name: 'Alpha', ...startingSettings },
    history: [],
    older: false,
    timeZoneSaved: false,
  });
});

it('changes settings for a lead, and lists each change with who made it and when, by the server’s clock', async () => {
  const asta = await signedIn('alpha.lead');
  const first = new Date('2026-11-24T13:05:00.000Z');
  const time = vi.spyOn(clock, 'now').mockReturnValue(first);

  const once = await changed(await asta.change({ name: '  Alpha Copenhagen ', accent: 'purple' }));
  expect(once.settings).toEqual({
    ...startingSettings,
    name: 'Alpha Copenhagen',
    accent: 'purple',
  });
  const entry = { id: expect.any(String) as string, by: 'Asta Example', at: first.toISOString() };
  // Newest first; the changes of one save, in the order the settings stand on the page, last first.
  expect(once.history).toStrictEqual([
    { ...entry, setting: 'accent', from: 'green', to: 'purple' },
    { ...entry, setting: 'name', from: 'Alpha', to: 'Alpha Copenhagen' },
  ]);

  const later = new Date('2026-11-25T08:00:00.000Z');
  time.mockReturnValue(later);
  const twice = await changed(
    await asta.change({
      timeZone: 'europe/copenhagen',
      weekStart: 'sunday',
      leaderboard: 'off',
      xpSmall: 15,
      xpMedium: 30,
      xpLarge: 60,
    }),
  );
  expect(twice.settings).toEqual({
    budgetLimitMinor: null,
    currency: 'DKK',
    name: 'Alpha Copenhagen',
    timeZone: 'Europe/Copenhagen',
    weekStart: 'sunday',
    accent: 'purple',
    leaderboard: 'off',
    xpSmall: 15,
    xpMedium: 30,
    xpLarge: 60,
  });
  expect(
    settingsIn(twice.history).map(({ setting, from, to, at }) => [setting, from, to, at]),
  ).toEqual([
    ['xpLarge', 50, 60, later.toISOString()],
    ['xpMedium', 25, 30, later.toISOString()],
    ['xpSmall', 10, 15, later.toISOString()],
    ['leaderboard', 'opt-out', 'off', later.toISOString()],
    ['weekStart', 'monday', 'sunday', later.toISOString()],
    ['timeZone', 'UTC', 'Europe/Copenhagen', later.toISOString()],
    ['accent', 'green', 'purple', first.toISOString()],
    ['name', 'Alpha', 'Alpha Copenhagen', first.toISOString()],
  ]);
  // What a lead reads afterwards is what the change answered.
  expect(await asta.settings()).toEqual(twice);
});

it('holds the XP of the three sizes in order, against what the chapter has, and writes nothing it refuses', async () => {
  const asta = await signedIn('alpha.lead');
  const refused = async (change: SettingsChange) => {
    const answer = await asta.change(change);
    return [answer.status, await answer.json()];
  };
  // A chapter starts with 10, 25 and 50. A small task may not earn more than a medium one, nor a
  // medium one more than a large one, whichever of them the change names.
  expect(await refused({ xpSmall: 26 })).toEqual([409, { refused: 'xpOrder' }]);
  expect(await refused({ xpMedium: 51 })).toEqual([409, { refused: 'xpOrder' }]);
  expect(await refused({ xpLarge: 24 })).toEqual([409, { refused: 'xpOrder' }]);
  expect(await refused({ xpSmall: 30, xpMedium: 20 })).toEqual([409, { refused: 'xpOrder' }]);
  // One good setting does not carry a refused one: nothing of the change is made or listed.
  expect(await refused({ name: 'Alpha Copenhagen', xpSmall: 26 })).toEqual([
    409,
    { refused: 'xpOrder' },
  ]);
  expect(await asta.settings()).toEqual({
    settings: { name: 'Alpha', ...startingSettings },
    history: [],
    older: false,
    timeZoneSaved: false,
  });

  // Equal is in order, and so is a change that moves two sizes past where one alone could not go.
  expect((await changed(await asta.change({ xpSmall: 25 }))).settings.xpSmall).toBe(25);
  const moved = await changed(await asta.change({ xpMedium: 60, xpLarge: 60 }));
  expect(moved.settings).toMatchObject({ xpSmall: 25, xpMedium: 60, xpLarge: 60 });
});

it('lists changes in the order the store made them, also when the clocks of two requests cross', async () => {
  const asta = await signedIn('alpha.lead');
  // A request reads the clock before it reaches the store: the first to arrive there may carry
  // the later time.
  const [later, earlier] = ['2026-11-24T13:00:05.000Z', '2026-11-24T13:00:01.000Z'];
  const time = vi.spyOn(clock, 'now').mockReturnValue(new Date(later));
  await changed(await asta.change({ xpSmall: 11 }));
  time.mockReturnValue(new Date(earlier));
  const { history } = await changed(await asta.change({ xpSmall: 12 }));

  // Newest first as the store made them, each from what the one before it left; the time is kept
  // as it was read, for what a person is shown.
  expect(settingsIn(history).map(({ from, to, at }) => [from, to, at])).toEqual([
    [11, 12, earlier],
    [10, 11, later],
  ]);
});

it('says with its answer which settings a change changed, and none where it changed nothing', async () => {
  const asta = await signedIn('alpha.lead');
  const made = async (change: SettingsChange) =>
    (await (await asta.change(change)).json<{ changed: string[] }>()).changed;

  expect(await made({ accent: 'green', xpSmall: 12, name: ' Alpha ' })).toEqual(['xpSmall']);
  // As a page that is behind asks for what another lead has set already.
  expect(await made({ xpSmall: 12 })).toEqual([]);
  expect(await made({ name: 'Alpha Copenhagen', leaderboard: 'off' })).toEqual([
    'name',
    'leaderboard',
  ]);
  // A reading says nothing of the kind.
  expect(await (await asta.read()).json()).not.toHaveProperty('changed');
});

it('has saved no time zone until a lead saves one, which UTC, where every chapter starts, can be too', async () => {
  const asta = await signedIn('alpha.lead');
  expect(await asta.settings()).toMatchObject({
    settings: { timeZone: 'UTC' },
    timeZoneSaved: false,
  });
  // Another setting saves no time zone.
  expect((await changed(await asta.change({ accent: 'blue' }))).timeZoneSaved).toBe(false);

  // A lead who means UTC says so once, and it is listed: from then on a zone is saved.
  const chosen = await asta.change({ timeZone: 'UTC' });
  expect(await chosen.clone().json()).toMatchObject({ changed: ['timeZone'], timeZoneSaved: true });
  expect((await changed(chosen)).history[0]).toMatchObject({
    by: 'Asta Example',
    setting: 'timeZone',
    from: 'UTC',
    to: 'UTC',
  });
  // Said again, it changes nothing and is listed no more.
  const again = await asta.change({ timeZone: 'UTC' });
  expect(await again.clone().json()).toMatchObject({ changed: [], timeZoneSaved: true });
  expect((await changed(again)).history).toHaveLength(2);

  // Any other zone is a change like every change, and saves one as well.
  const bodil = await signedIn('beta.lead');
  const moved = await changed(await bodil.change({ timeZone: 'Europe/Copenhagen' }));
  expect(moved).toMatchObject({ settings: { timeZone: 'Europe/Copenhagen' }, timeZoneSaved: true });
});

it('lists nothing for a setting that is set to what it is', async () => {
  const asta = await signedIn('alpha.lead');

  const same = await changed(await asta.change({ name: ' Alpha ', xpMedium: 25, accent: 'green' }));
  expect(same).toEqual({
    settings: { name: 'Alpha', ...startingSettings },
    history: [],
    older: false,
    timeZoneSaved: false,
  });
  const one = await changed(await asta.change({ name: 'Alpha', xpSmall: 12, xpMedium: 25 }));
  expect(settingsIn(one.history).map(({ setting, from, to }) => [setting, from, to])).toEqual([
    ['xpSmall', 10, 12],
  ]);
});

it.each(['alpha.coordinator', 'alpha.member1'])(
  'refuses %s the settings and their history, and any change, with 403',
  async (person) => {
    const [somebody, asta] = [await signedIn(person), await signedIn('alpha.lead')];

    const read = await somebody.read();
    expect([read.status, await read.text()]).toEqual([403, '']);
    const asked = await somebody.change({ name: 'Theirs now', xpLarge: 1000 });
    expect([asked.status, await asked.text()]).toEqual([403, '']);

    expect(await asta.settings()).toEqual({
      settings: { name: 'Alpha', ...startingSettings },
      history: [],
      older: false,
      timeZoneSaved: false,
    });
    expect(await alphaInDirectory()).toEqual({ slug: 'alpha', name: 'Alpha' });
  },
);

it('refuses with 400 whatever cannot be a setting, before any store is asked, and changes nothing', async () => {
  const asta = await signedIn('alpha.lead');
  const reached = vi.spyOn(env.CHAPTER, 'getByName');

  const unusable: unknown[] = [
    {},
    [],
    'purple',
    { name: '   ' },
    { name: 'a'.repeat(61) },
    { name: 5 },
    { timeZone: 'Mars/Olympus_Mons' },
    // The platform takes an offset for a zone: a chapter's week needs a place, with its summer time.
    { timeZone: '+01:00' },
    { timeZone: '' },
    { weekStart: 'someday' },
    { accent: 'pink' },
    // Red was a choice while the story was built. It is the colour of an error, and no accent.
    { accent: 'red' },
    { accent: '#13D6B0' },
    { leaderboard: 'on' },
    { xpSmall: 0 },
    { xpMedium: 1.5 },
    { xpLarge: 1001 },
    { xpLarge: '60' },
    { xpSmall: null },
    // One good setting does not carry a bad one, an unknown one, or a word on who and when.
    { accent: 'purple', xpSmall: 0 },
    { accent: 'purple', colour: 'purple' },
    { accent: 'purple', by: 'Aksel Example' },
    { accent: 'purple', at: '2020-01-01T00:00:00.000Z' },
  ];
  for (const body of unusable) {
    expect((await asta.change(body)).status, JSON.stringify(body)).toBe(400);
  }
  const notJson = await ask('/api/c/alpha/settings', {
    method: 'PATCH',
    headers: asta.headers,
    body: '{',
  });
  expect(notJson.status).toBe(400);
  expect(reached).not.toHaveBeenCalled();

  reached.mockRestore();
  expect((await asta.settings()).history).toEqual([]);
});

it('makes a new name the chapter’s everywhere, and leaves its address as it was', async () => {
  const [asta, alma] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  await changed(await asta.change({ name: 'Alpha Copenhagen' }));

  expect(await alphaInDirectory()).toEqual({ slug: 'alpha', name: 'Alpha Copenhagen' });
  expect((await alma.me()).chapter).toEqual({
    slug: 'alpha',
    name: 'Alpha Copenhagen',
    accent: 'green',
  });
  const session = await ask('/api/session', { headers: alma.headers });
  expect(sessionSchema.parse(await session.json()).chapters).toEqual([
    { slug: 'alpha', name: 'Alpha Copenhagen' },
  ]);
  // Beta is as it was: nothing of Alpha's settings is another chapter's.
  const bodil = await signedIn('beta.lead');
  expect(await bodil.settings()).toEqual({
    settings: { name: 'Beta', ...startingSettings },
    history: [],
    older: false,
    timeZoneSaved: false,
  });
});

it('finishes a rename that the directory missed, with the next change', async () => {
  const asta = await signedIn('alpha.lead');
  await changed(await asta.change({ name: 'Alpha Copenhagen' }));
  // As if the step after the store's had failed: the directory still has the name before.
  await env.DIRECTORY.exec("UPDATE chapters SET name = 'Alpha' WHERE id = 'demo-alpha'");

  const next = await changed(await asta.change({ xpSmall: 11 }));
  expect(next.settings.name).toBe('Alpha Copenhagen');
  expect(await alphaInDirectory()).toEqual({ slug: 'alpha', name: 'Alpha Copenhagen' });
});

it('answers a change the store kept though the directory’s step failed, and a reading of the settings finishes the step', async () => {
  const asta = await signedIn('alpha.lead');
  // The directory refuses the one statement that renames a chapter, and nothing else.
  const prepare = env.DIRECTORY.prepare.bind(env.DIRECTORY);
  const away = vi.spyOn(env.DIRECTORY, 'prepare').mockImplementation((query) => {
    if (/^update "chapters"/i.test(query)) throw new Error('The directory is away.');
    return prepare(query);
  });
  const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  // The store made the change and listed it: the answer says so, and is no failure.
  const kept = await changed(await asta.change({ name: 'Alpha Copenhagen' }));
  expect(kept.settings.name).toBe('Alpha Copenhagen');
  expect(kept.history).toMatchObject([{ setting: 'name', to: 'Alpha Copenhagen' }]);
  expect(await alphaInDirectory()).toEqual({ slug: 'alpha', name: 'Alpha' });
  // Nor is a reading one, while the directory is still away. The log is told, without a value.
  expect((await asta.read()).status).toBe(200);
  expect(logged.mock.calls.flat().join(' ')).toMatch(/PATCH .*settings.*GET .*settings/s);
  expect(logged.mock.calls.flat().join(' ')).not.toContain('Copenhagen');

  away.mockRestore();
  expect((await asta.settings()).settings.name).toBe('Alpha Copenhagen');
  expect(await alphaInDirectory()).toEqual({ slug: 'alpha', name: 'Alpha Copenhagen' });
});

it('tells every member the chapter’s accent with who they are, and nothing else of its settings', async () => {
  const [asta, alma] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  expect((await alma.me()).chapter.accent).toBe('green');

  await changed(await asta.change({ accent: 'yellow', xpLarge: 75, leaderboard: 'off' }));
  const told = await (
    await ask('/api/c/alpha/me', { headers: alma.headers })
  ).json<{
    chapter: object;
  }>();
  expect(told.chapter).toStrictEqual({ slug: 'alpha', name: 'Alpha', accent: 'yellow' });
});

it('reads an accent that is no longer among the choices as the brand green, and lets a lead choose anew', async () => {
  const [asta, alma] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  await changed(await asta.change({ accent: 'purple' }));
  // As a store could hold it from the days when red was offered: demo and test chapters only.
  await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) => {
    storage.sql.exec("UPDATE settings SET accent = 'red'");
  });

  // Neither the chapter's every screen nor the settings page is stopped by it.
  expect((await alma.me()).chapter.accent).toBe('green');
  expect((await asta.settings()).settings.accent).toBe('green');
  const anew = await changed(await asta.change({ accent: 'blue' }));
  expect(anew.settings.accent).toBe('blue');
  expect(anew.history[0]).toMatchObject({ setting: 'accent', from: 'green', to: 'blue' });
});

it('keeps the changes of two leads, to the same setting too, each under the name of who made it', async () => {
  const asta = await signedIn('alpha.lead');
  expect((await asta.changeMember('alpha.coordinator', { role: 'lead' })).status).toBe(200);
  const aksel = await signedIn('alpha.coordinator');

  // At the same moment: each a setting of their own, and both the XP of a large task.
  const answers = await Promise.all([
    asta.change({ weekStart: 'sunday', xpLarge: 60 }),
    aksel.change({ leaderboard: 'opt-in', xpLarge: 70 }),
  ]);
  expect(answers.map(({ status }) => status)).toEqual([200, 200]);

  const { settings, history } = await asta.settings();
  expect(settings).toMatchObject({ weekStart: 'sunday', leaderboard: 'opt-in' });
  // Nothing is lost unseen: the later change of the two is the setting, and the history holds both,
  // the later one from what the earlier one made it.
  const large = settingsIn(history)
    .filter(({ setting }) => setting === 'xpLarge')
    .reverse();
  expect(large.map(({ by }) => by).sort()).toEqual(['Aksel Example', 'Asta Example']);
  expect(large.map(({ from }) => from)).toEqual([50, large[0]?.to]);
  expect(settings.xpLarge).toBe(large[1]?.to);
  expect(settingsIn(history)).toHaveLength(4);
  expect(history.some((entry) => 'kind' in entry && entry.kind === 'role-changed')).toBe(true);
});

it('keeps a lead’s name in the history when they are paused, and when they are removed', async () => {
  const asta = await signedIn('alpha.lead');
  expect((await asta.changeMember('alpha.coordinator', { role: 'lead' })).status).toBe(200);
  const aksel = await signedIn('alpha.coordinator');
  await changed(await aksel.change({ accent: 'blue' }));

  for (const status of ['paused', 'removed']) {
    expect((await asta.changeMember('alpha.coordinator', { status })).status, status).toBe(200);
    const listed = (await asta.settings()).history;
    expect(settingsIn(listed), status).toMatchObject([
      { by: 'Aksel Example', setting: 'accent', from: 'green', to: 'blue' },
    ]);
    expect(
      listed.some(
        (entry) =>
          'kind' in entry &&
          entry.kind === (status === 'paused' ? 'membership-paused' : 'member-removed'),
      ),
      status,
    ).toBe(true);
    // And he changes nothing more, also asked of the store itself, whatever the directory says.
    expect((await aksel.change({ accent: 'yellow' })).status, status).toBe(404);
    const change: SettingsChange = { accent: 'yellow' };
    const store = env.CHAPTER.getByName('demo-alpha');
    expect(
      await store.changeSettings('demo-alpha.coordinator', change, 'Alpha', clock.now()),
      status,
    ).toBeUndefined();
    expect(await store.settingsFor('demo-alpha.coordinator', 'Alpha'), status).toBeUndefined();
  }
  expect((await asta.settings()).settings.accent).toBe('blue');
});

it('answers nobody who is not a member of the chapter, asked of the store itself', async () => {
  const store = env.CHAPTER.getByName('demo-alpha');
  // Beta's lead is a lead, and nobody in Alpha.
  expect(await store.settingsFor('demo-beta.lead', 'Alpha')).toBeUndefined();
  expect(
    await store.changeSettings('demo-beta.lead', { accent: 'yellow' }, 'Alpha', clock.now()),
  ).toBeUndefined();
  expect(await store.nameKept()).toBeUndefined();
});

it('answers the hundred newest changes, and says that older ones are kept', async () => {
  const asta = await signedIn('alpha.lead');
  const time = vi.spyOn(clock, 'now');
  for (let at = 0; at < 101; at += 1) {
    time.mockReturnValue(new Date(Date.UTC(2026, 10, 24, 12, 0, at)));
    expect((await asta.change({ xpLarge: 100 + at })).status).toBe(200);
  }

  const { history, older } = await asta.settings();
  expect(history).toHaveLength(100);
  expect(older).toBe(true);
  const changes = settingsIn(history);
  expect([changes[0]?.to, changes.at(-1)?.to]).toEqual([200, 101]);
});

it('goes back to what a chapter starts with when the demo data is loaded again', async () => {
  const asta = await signedIn('alpha.lead');
  await changed(await asta.change({ name: 'Alpha Copenhagen', accent: 'purple', xpSmall: 12 }));

  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
  expect(await asta.settings()).toEqual({
    settings: { name: 'Alpha', ...startingSettings },
    history: [],
    older: false,
    timeZoneSaved: false,
  });
});

it('binds a settings view and its edits to the authenticated chapter lead', async () => {
  const greta = await signedIn('alpha.lead');
  const nora = await signedIn('alpha.coordinator');
  const first = memberId('alpha.lead');
  const next = memberId('alpha.coordinator');
  expect((await greta.changeMember('alpha.coordinator', { role: 'lead' })).status).toBe(200);
  expect(
    (
      await ask('/api/c/alpha/settings', {
        headers: { ...nora.headers, 'X-Expected-Member': first },
      })
    ).status,
  ).toBe(412);
  const bound = await ask('/api/c/alpha/settings', {
    headers: { ...nora.headers, 'X-Expected-Member': next },
  });
  expect(await bound.json()).toMatchObject({ memberId: next });
  for (const change of [{ budgetLimitMinor: 125 }, { currency: 'EUR' }]) {
    expect((await nora.change(change)).status).toBe(400);
    expect((await nora.change({ ...change, expectedMember: first })).status).toBe(412);
  }
  expect((await nora.change({ name: 'Stale name', expectedMember: first })).status).toBe(412);
  const unchanged = await nora.settings();
  expect(unchanged.settings).toMatchObject({
    currency: 'DKK',
    budgetLimitMinor: null,
    name: 'Alpha',
  });
  expect(settingsIn(unchanged.history)).toEqual([]);
  expect(unchanged.history).toMatchObject([
    { kind: 'role-changed', by: 'Asta Example', member: 'Aksel Example', to: 'lead' },
  ]);
  const saved = await nora.change({
    currency: 'EUR',
    budgetLimitMinor: 12500,
    expectedMember: next,
  });
  expect(saved.status).toBe(200);
  expect(await saved.json()).toMatchObject({
    memberId: next,
    settings: { currency: 'EUR', budgetLimitMinor: 12500 },
  });
  expect((await nora.change({ name: 'Alpha volunteers' })).status).toBe(200);
});

it('rejects a combined budget and time-zone change atomically before notifying event tabs', async () => {
  const lead = await signedIn('alpha.lead');
  const before = await lead.settings();
  const opened = await ask('/api/c/alpha/live', {
    headers: { ...lead.headers, Upgrade: 'websocket' },
  });
  const socket = opened.webSocket;
  if (!socket) throw new Error('Missing chapter socket');
  socket.accept();
  const messages: unknown[] = [];
  const drained = new Promise<void>((resolve) => {
    socket.addEventListener('message', ({ data }) => {
      messages.push(data);
      if (data === liveEvents.tasks) resolve();
    });
  });
  try {
    const change = { budgetLimitMinor: 12500, timeZone: 'Europe/Copenhagen' };
    expect((await lead.change(change)).status).toBe(400);
    expect((await lead.change({ ...change, expectedMember: '' })).status).toBe(400);
    expect(
      (await lead.change({ ...change, expectedMember: memberId('alpha.coordinator') })).status,
    ).toBe(412);
    expect(await lead.settings()).toEqual(before);
    // WebSocket frames arrive in order. A later independent word delimits the observation.
    await env.CHAPTER.getByName('demo-alpha').broadcast(liveEvents.tasks);
    await drained;
    expect(messages).toEqual([liveEvents.tasks]);
  } finally {
    socket.close();
  }
});
