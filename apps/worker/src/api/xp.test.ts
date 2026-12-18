import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it, vi } from 'vitest';
import { feedSchema, liveEvents } from '@nucleate/shared';
import { weekSchema } from '@nucleate/shared/focus';
import { chapterSettingsSchema } from '@nucleate/shared/settings-history';
import { xpHistorySchema } from '@nucleate/shared/xp-history';
import type { ChapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import worker from '../index';

// XP for focus time, a member's own XP history and a lead's correction (story 8.1). The clock is
// the server's one clock, which these tests set: nothing here waits. Alpha is on UTC until a test
// says otherwise, and starts with one award: Anton's task, approved three days before, for 25 XP.

const origin = 'https://nucleate.test';
const minute = 60_000;
const thursday = '2037-03-26T09:00:00Z';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
const [asta, alma, anton] = [idOf('lead'), idOf('member1'), idOf('member2')];
/** Sets the server's clock. */
const at = (moment: string | number) => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(moment));
};
const noProfile = { line: '', work: '', skills: [], wants: [], timeZone: null, showEmail: false };

/** A browser signed in as a demo person, and what it asks about XP. */
async function signedIn(person: string, chapter = person.split('.')[0]) {
  const door = await ask('/api/demo/session/' + person, {
    method: 'POST',
    headers: { Origin: origin },
  });
  expect(door.status).toBe(204);
  const headers = {
    Origin: origin,
    Cookie: door.headers.getSetCookie()[0]?.split(';')[0] ?? '',
    'Content-Type': 'application/json',
  };
  const to = `/api/c/${chapter}`;
  const send = (path: string, body: unknown, method = 'POST', more = {}) =>
    ask(to + path, { method, headers: { ...headers, ...more }, body: JSON.stringify(body) });
  const get = (path: string, more: Record<string, string> = {}) =>
    ask(to + path, { headers: { ...headers, ...more } });
  const history = async (before = '') =>
    xpHistorySchema.parse(await (await get('/xp' + before)).json());
  /** Ends a session with its record, or with the answer of one that stopped. */
  const end = (id: string, seconds: number, workedMinutes?: number) => {
    const record = seconds >= 300 ? { done: 'Done', share: false } : undefined;
    return send(`/sessions/${id}/end`, { record, workedMinutes });
  };
  return {
    headers,
    send,
    get,
    history,
    end,
    /** Their own entries, newest first, as kind and XP, and their total. */
    ledger: async () => {
      const { xp, entries } = await history();
      return { xp, entries: entries.map((entry) => `${entry.kind} ${entry.xp}`) };
    },
    start: async () => {
      const id = crypto.randomUUID();
      const session = { id, label: 'Draft the partner email', taskId: null, minutes: null };
      expect((await send('/sessions', session)).status).toBe(201);
      return id;
    },
    /** Records a session that starts now and is worked so many minutes, and leaves the clock at its end. */
    async worked(minutes: number) {
      const id = await this.start();
      at(clock.now().getTime() + minutes * minute);
      expect((await end(id, minutes * 60)).status).toBe(200);
      return id;
    },
    /** A lead's correction of a member's XP, under an id of its own unless one is given. */
    correct: (member: string, body: unknown, id: string = crypto.randomUUID(), more = {}) =>
      send(`/people/${member}/xp-corrections/${id}`, body, 'PUT', more),
    /** Opens a tab's socket into the chapter, as the app's page does, and keeps what it hears. */
    tab: async () => {
      const opened = await get('/live', { Upgrade: 'websocket' });
      const socket = opened.webSocket;
      if (!socket) throw new Error('The live route opened no websocket.');
      socket.accept();
      const heard: string[] = [];
      socket.addEventListener('message', (event) => {
        heard.push(String(event.data));
      });
      return heard;
    },
  };
}

const store = () => env.CHAPTER.getByName('demo-alpha');
/** Every row of Alpha's ledger that story 8.1 writes, in the order written. */
const written = () =>
  runInDurableObject(store(), (_: ChapterStore, { storage }) =>
    storage.sql
      .exec<{ member_id: string; kind: string; amount: number; reason: string; by_id: string }>(
        "SELECT member_id, kind, amount, reason, by_id FROM xp_ledger WHERE kind IN ('focus', 'correction') ORDER BY rowid",
      )
      .toArray()
      .map((row) => `${row.member_id.replace('member-demo-alpha.', '')} ${row.kind} ${row.amount}`),
  );

beforeEach(async () => {
  vi.restoreAllMocks();
  at(thursday);
  const reset = await ask('/api/demo/reset', { method: 'POST', headers: seed });
  expect(reset.status).toBe(204);
});

it('gives focus time one XP for each ten minutes of the sessions that ended on a day, and six a day at most', async () => {
  const one = await signedIn('alpha.member1');
  expect(await one.ledger()).toEqual({ xp: 0, entries: [] });

  // Twenty-five minutes are 2 XP. Twenty-five more make fifty for the day, 5 XP: 3 more, which
  // two sessions counted alone would not come to.
  await one.worked(25);
  expect(await one.ledger()).toEqual({ xp: 2, entries: ['focus 2'] });
  await one.worked(25);
  expect(await one.ledger()).toEqual({ xp: 5, entries: ['focus 3', 'focus 2'] });
  // Nine minutes more are fifty-nine: nothing yet, and no entry of nought. One more is the hour.
  await one.worked(9);
  expect(await one.ledger()).toEqual({ xp: 5, entries: ['focus 3', 'focus 2'] });
  await one.worked(5);
  expect((await one.ledger()).entries).toEqual(['focus 1', 'focus 3', 'focus 2']);
  // An hour counts, and more adds nothing: not ninety minutes more, and not four hours.
  await one.worked(90);
  await one.worked(239);
  expect(await one.ledger()).toEqual({ xp: 6, entries: ['focus 1', 'focus 3', 'focus 2'] });
  // A session under five minutes is not recorded, and earns nothing on any day.
  at('2037-03-27T09:00:00Z');
  await one.worked(4);
  expect((await one.ledger()).xp).toBe(6);
  // The next day starts at nought: ten minutes are 1 XP again, dated by the server's clock.
  await one.worked(10);
  const next = await one.history();
  expect(next.xp).toBe(7);
  expect(next.entries[0]).toMatchObject({ kind: 'focus', xp: 1, at: '2037-03-27T09:14:00.000Z' });
  expect(await written()).toEqual([
    ...['member1 focus 2', 'member1 focus 3', 'member1 focus 1', 'member1 focus 1'],
  ]);
  // The week reads the same ledger: 6 XP on Thursday, 1 on Friday.
  const week = weekSchema.parse(await (await one.get('/sessions/week')).json());
  expect(week.thisWeek.slice(3, 5).map(({ xp }) => xp)).toEqual([6, 1]);
});

it('counts a day by the chapter’s own clock, and a session on the day it ended', async () => {
  const [one, lead] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  const settings = { timeZone: 'Europe/Copenhagen' };
  expect((await lead.send('/settings', settings, 'PATCH')).status).toBe(200);
  // An hour that ends at ten to midnight in Copenhagen, 22:50 by UTC: that day's 6 XP.
  at('2037-03-26T21:50:00Z');
  await one.worked(60);
  // Half an hour that ends at twenty past midnight there, still the same day by UTC: it is the
  // next day's, though it started before midnight, and that day has earned nothing yet.
  await one.worked(30);
  expect(await one.ledger()).toEqual({ xp: 9, entries: ['focus 3', 'focus 6'] });
  expect((await one.history()).entries.map((entry) => entry.at)).toEqual([
    '2037-03-26T23:20:00.000Z',
    '2037-03-26T22:50:00.000Z',
  ]);
  // The rest of that day's hour, at one in the night there.
  await one.worked(40);
  expect((await one.ledger()).entries).toEqual(['focus 3', 'focus 3', 'focus 6']);
});

it('awards a session once: also when its end arrives twice, from two tabs, after the store has slept, and for an answer of four hours', async () => {
  const one = await signedIn('alpha.member1');
  const id = await one.start();
  at(clock.now().getTime() + 30 * minute);
  // Two tabs end the same session at one moment: one of them ends it.
  const ends = await Promise.all([one.end(id, 1800), one.end(id, 1800)]);
  expect(ends.map(({ status }) => status).sort()).toEqual([200, 404]);
  expect((await one.end(id, 1800)).status).toBe(404);
  expect(await written()).toEqual(['member1 focus 3']);

  // The store sleeps: what the day has earned is read from its rows, not remembered.
  await evictDurableObject(store());
  await one.worked(20);
  expect(await written()).toEqual(['member1 focus 3', 'member1 focus 2']);
  await evictDurableObject(store());
  expect(await one.ledger()).toEqual({ xp: 5, entries: ['focus 2', 'focus 3'] });

  // A session left running for four hours is ended with its member's own answer. Whatever
  // they answer, the day is 6 XP at most.
  const left = await one.start();
  at(clock.now().getTime() + 300 * minute);
  expect((await one.end(left, 240 * 60, 240)).status).toBe(200);
  expect(await written()).toEqual(['member1 focus 3', 'member1 focus 2', 'member1 focus 1']);
  // An answer of no time at all is a session that is not recorded, and earns nothing.
  at('2037-03-28T09:00:00Z');
  const again = await one.start();
  at(clock.now().getTime() + 300 * minute);
  expect((await one.end(again, 0, 0)).status).toBe(200);
  expect((await one.ledger()).xp).toBe(6);
});

it('tells a member their own history and nobody else’s, a page at a time, to the member the tab was opened as', async () => {
  const [one, two, lead] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.lead'),
  ];
  await one.worked(30);
  // Anton's is his own: the task the demo chapter starts with. The lead's is empty.
  const his = await two.history();
  expect(his).toMatchObject({ memberId: anton, xp: 25, next: null });
  expect(his.entries.map(({ kind, xp }) => [kind, xp])).toEqual([['task-approved', 25]]);
  expect(await lead.history()).toEqual({ memberId: asta, xp: 0, entries: [], next: null });
  expect((await one.history()).memberId).toBe(alma);

  // No address names a member: there is no way to ask for another's, as a lead or as anybody.
  for (const path of [`/xp/${alma}`, `/people/${alma}/xp`, `/xp?member=${alma}`]) {
    const asked = await lead.get(path);
    if (asked.status === 200) expect(await asked.json()).toMatchObject({ memberId: asta, xp: 0 });
    else expect(asked.status, path).toBe(404);
  }
  expect((await one.get('/xp', { 'X-Expected-Member': anton })).status).toBe(412);
  expect((await one.get('/xp', { 'X-Expected-Member': alma })).status).toBe(200);
  expect((await ask('/api/c/alpha/xp', { headers: { Origin: origin } })).status).toBe(401);
  for (const before of ['abc', '12', '1|2|3', '1%7C2%20OR%201=1'])
    expect((await one.get(`/xp?before=${before}`)).status, before).toBe(400);

  // Fifty entries a page, newest first: every entry is on one page, and on one only.
  for (let made = 1; made <= 53; made += 1) {
    at(clock.now().getTime() + (made % 3 === 0 ? 0 : minute));
    expect((await lead.correct(alma, { xp: 1, reason: `Shift ${made}` })).status).toBe(200);
  }
  const first = await one.history();
  expect(first.xp).toBe(56);
  expect(first.entries).toHaveLength(50);
  expect(first.entries[0]).toMatchObject({ kind: 'correction', reason: 'Shift 53' });
  const rest = await one.history(`?before=${encodeURIComponent(first.next ?? '')}`);
  expect(rest.next).toBeNull();
  expect(rest.entries.map((entry) => ('reason' in entry ? entry.reason : entry.kind))).toEqual([
    ...['Shift 3', 'Shift 2', 'Shift 1', 'focus'],
  ]);
  const all = [...first.entries, ...rest.entries].map(({ id }) => id);
  expect(new Set(all).size).toBe(54);
  // Home tells the same member the same entries, the newest hundred, and the same total.
  const home = feedSchema.parse(await (await one.get('/feed')).json());
  expect(home.xp).toBe(56);
  expect(home.mine.map(({ id }) => id)).toEqual(all);
});

it('lets a lead correct another member’s XP with a reason, once, and tells the member who and why', async () => {
  const [lead, coordinator, one, two] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.coordinator'),
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
  ];
  // Anton has 25 XP. Ten are taken away, by the server's clock.
  at('2037-03-26T10:30:00Z');
  const id = crypto.randomUUID();
  const made = await lead.correct(anton, { xp: -10, reason: '  Approved twice\n by mistake ' }, id);
  expect(made.status).toBe(200);
  expect(await made.json()).toEqual({ xp: -10, reason: 'Approved twice by mistake' });
  const his = await two.history();
  expect(his.xp).toBe(15);
  expect(his.entries[0]).toEqual({
    ...{ id, kind: 'correction', xp: -10, at: '2037-03-26T10:30:00.000Z' },
    ...{ by: 'Asta Example', reason: 'Approved twice by mistake' },
  });

  // The same correction arriving again is the one that was made. Under its id with other words
  // it is no correction: refused, and nothing is written (review 1, should-fix 1).
  at('2037-03-26T11:00:00Z');
  const replay = await lead.correct(anton, { xp: -10, reason: 'Approved twice by mistake' }, id);
  expect([replay.status, await replay.json()]).toEqual([
    200,
    { xp: -10, reason: 'Approved twice by mistake' },
  ]);
  for (const changed of [
    { xp: 7, reason: 'Approved twice by mistake' },
    { xp: -10, reason: 'Something else' },
  ]) {
    const refused = await lead.correct(anton, changed, id);
    expect([refused.status, await refused.json()]).toEqual([409, { refused: 'changed' }]);
  }
  // Its id is no way to another member's ledger, and no other lead's to write under.
  expect((await lead.correct(alma, { xp: 5, reason: 'Other' }, id)).status).toBe(404);
  expect(await written()).toEqual(['member2 correction -10']);

  // What a lead takes away is taken, whatever the member holds: a total may go under nought, so
  // that no answer to a lead says anything of it (review 1, must-fix 1).
  expect((await lead.correct(anton, { xp: -16, reason: 'Too much' })).status).toBe(200);
  expect((await lead.correct(alma, { xp: -1, reason: 'She has none' })).status).toBe(200);
  expect((await two.history()).xp).toBe(-1);
  expect((await one.history()).xp).toBe(-1);
  // A lead's own XP is another lead's to correct: the one permissions function says no.
  expect((await lead.correct(asta, { xp: 50, reason: 'For me' })).status).toBe(403);

  // Each correction is listed in the chapter's history, which its leads read and nobody else:
  // who made it, whose XP, how much and why, newest first.
  const told = chapterSettingsSchema.parse(await (await lead.get('/settings')).json());
  expect(told.history.map((entry) => ('xp' in entry ? entry : entry.id))).toEqual([
    expect.objectContaining({ by: 'Asta Example', member: 'Alma Example', xp: -1 }),
    expect.objectContaining({ by: 'Asta Example', member: 'Anton Example', xp: -16 }),
    {
      ...{ id: expect.any(String) as string, kind: 'xp-corrected', by: 'Asta Example' },
      ...{ at: '2037-03-26T10:30:00.000Z', member: 'Anton Example', xp: -10 },
      reason: 'Approved twice by mistake',
    },
  ]);
  for (const other of [coordinator, one, two])
    expect((await other.get('/settings')).status).toBe(403);

  // Only a lead may, by the one permissions function: not a coordinator, and not a member.
  for (const other of [coordinator, one, two])
    expect((await other.correct(anton, { xp: 5, reason: 'Kind' })).status).toBe(403);
  // What is no correction is refused before anybody is looked for.
  for (const body of [
    ...[
      { xp: 0, reason: 'None' },
      { xp: 501, reason: 'Much' },
      { xp: 2.5, reason: 'Half' },
    ],
    ...[{ xp: 5 }, { xp: 5, reason: ' ' }, { reason: 'Why' }, { xp: 5, reason: 'x'.repeat(141) }],
    { xp: 5, reason: 'Why', memberId: alma },
  ])
    expect((await lead.correct(anton, body)).status, JSON.stringify(body)).toBe(400);
  expect((await lead.correct(anton, { xp: 5, reason: 'Why' }, 'x'.repeat(65))).status).toBe(404);
  const asAnother = { 'X-Expected-Member': alma };
  expect((await lead.correct(anton, { xp: 5, reason: 'Why' }, undefined, asAnother)).status).toBe(
    412,
  );
  const signedOut = { method: 'PUT', headers: { Origin: origin }, body: '{}' };
  expect((await ask(`/api/c/alpha/people/${anton}/xp-corrections/x`, signedOut)).status).toBe(401);
  expect(await written()).toEqual([
    ...['member2 correction -10', 'member2 correction -16', 'member1 correction -1'],
  ]);
});

it('answers a lead the same whatever the member holds, and nothing else a lead reads tells it (review 1)', async () => {
  // Every address of the chapter a lead reads without naming one thing, but the live socket.
  const reads = worker.routes
    .filter(({ method, path }) => method === 'GET' && path.startsWith('/api/c/:chapter/'))
    .map(({ path }) => path.replace('/api/c/:chapter', ''))
    .filter((path) => !path.includes(':') && path !== '/live');
  /**
   * What Asta, a lead, is told when Alma holds what `earn` gives her: the answers to four
   * corrections, each taking away more than the one before, then every read of hers and Alma's
   * page among the people. Each starts from the demo chapter afresh, at the same moment; ids are
   * left out, since each run makes its own.
   */
  const leadIsTold = async (
    earn: (alma: Awaited<ReturnType<typeof signedIn>>) => Promise<void>,
  ) => {
    at(thursday);
    expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
    const [lead, one] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
    await earn(one);
    at('2037-03-26T15:00:00Z');
    const told: string[] = [];
    for (const xp of [-1, -6, -7, -500]) {
      const made = await lead.correct(alma, { xp, reason: 'Probe' });
      told.push(`correct ${xp}: ${made.status} ${await made.text()}`);
    }
    for (const path of [...reads, '/people', `/people/${alma}`]) {
      const read = await lead.get(path);
      told.push(`${path}: ${read.status} ${await read.text()}`);
    }
    return told.map((said) => said.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'id'));
  };
  const nothing = await leadIsTold(() => Promise.resolve());
  // An hour of focus time: 6 XP, which no lead can add up from anything public.
  const anHour = await leadIsTold(async (one) => {
    await one.worked(60);
    expect((await one.history()).xp).toBe(6);
  });
  expect(anHour).toEqual(nothing);
  expect(nothing.slice(0, 4)).toEqual([
    'correct -1: 200 {"xp":-1,"reason":"Probe"}',
    'correct -6: 200 {"xp":-6,"reason":"Probe"}',
    'correct -7: 200 {"xp":-7,"reason":"Probe"}',
    'correct -500: 200 {"xp":-500,"reason":"Probe"}',
  ]);
});

it('corrects a paused member and nobody who is not here, and keeps a correction under its lead’s name', async () => {
  const [lead, two] = [await signedIn('alpha.lead'), await signedIn('alpha.member2')];
  const change = (member: string, status: string) =>
    lead.send(`/people/${member}`, { status }, 'PATCH');
  // Nobody with that id, and a member of another chapter: the same answer.
  const [nobody, betas] = [
    await lead.correct('member-demo-alpha.nobody', { xp: 5, reason: 'Why' }),
    await lead.correct('member-demo-beta.member1', { xp: 5, reason: 'Why' }),
  ];
  expect([nobody.status, betas.status]).toEqual([404, 404]);
  expect(await nobody.text()).toBe(await betas.text());
  // Beta's lead, at Alpha's address, is answered as at an address of no chapter.
  const stranger = await signedIn('beta.lead');
  const asked = (chapter: string) =>
    ask(`/api/c/${chapter}/people/${anton}/xp-corrections/${crypto.randomUUID()}`, {
      method: 'PUT',
      headers: stranger.headers,
      body: JSON.stringify({ xp: 5, reason: 'Why' }),
    });
  const [refused, nowhere] = [await asked('alpha'), await asked('nowhere')];
  expect([refused.status, nowhere.status]).toEqual([404, 404]);
  expect(await refused.text()).toBe(await nowhere.text());
  expect((await ask('/api/c/alpha/xp', { headers: stranger.headers })).status).toBe(404);

  // A paused member is still the chapter's, and reads the correction when resumed.
  expect((await change(anton, 'paused')).status).toBe(200);
  expect((await lead.correct(anton, { xp: 5, reason: 'Ran the stand' })).status).toBe(200);
  expect((await two.get('/xp')).status).toBe(404);
  expect((await change(anton, 'active')).status).toBe(200);
  expect((await two.ledger()).entries).toEqual(['correction 5', 'task-approved 25']);
  // A removed member is corrected no more.
  expect((await change(alma, 'removed')).status).toBe(200);
  expect((await lead.correct(alma, { xp: 5, reason: 'Late' })).status).toBe(404);
  expect(await written()).toEqual(['member2 correction 5']);
  // The lead who made it steps down and is removed: the entry keeps their name.
  const other = await signedIn('alpha.coordinator');
  expect(
    (await lead.send(`/people/${idOf('coordinator')}`, { role: 'lead' }, 'PATCH')).status,
  ).toBe(200);
  expect((await other.send(`/people/${asta}`, { status: 'removed' }, 'PATCH')).status).toBe(200);
  expect((await two.history()).entries[0]).toMatchObject({
    kind: 'correction',
    by: 'Asta Example',
  });
});

it('says nothing to any tab of XP, and tells no other member a member’s entries, also after the store has slept', async () => {
  const [one, two, lead] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.lead'),
  ];
  // Alma is hidden from who is working now: her sessions say nothing to anybody.
  const hidden = { ...noProfile, name: 'Alma Example', showWorking: false };
  expect((await one.send('/me', hidden, 'PUT')).status).toBe(200);
  const [hers, his, leads] = [await one.tab(), await two.tab(), await lead.tab()];
  await one.worked(60);
  expect((await lead.correct(alma, { xp: 9, reason: 'Okapi enclosure notes' })).status).toBe(200);
  expect((await one.history()).xp).toBe(15);
  await evictDurableObject(store());
  const [again, others] = [await one.tab(), await two.tab()];
  await one.worked(30);
  expect((await lead.correct(alma, { xp: -2, reason: 'Okapi counted twice' })).status).toBe(200);
  // A word said afterwards, a task claimed, reaches every tab: nothing came before it.
  expect((await two.send('/tasks/demo-alpha-task-1/claim', {})).status).toBe(200);
  for (const tab of [hers, his, leads, again, others]) {
    await vi.waitFor(() => {
      expect(tab).toContain(liveEvents.tasks);
    });
    expect(tab).toEqual([liveEvents.tasks]);
  }

  // Every address of the chapter that is read without naming one thing, and her page among the
  // people: to another member and to a lead, none holds an entry of hers or her total.
  const reads = worker.routes
    .filter(({ method, path }) => method === 'GET' && path.startsWith('/api/c/:chapter/'))
    .map(({ path }) => path.replace('/api/c/:chapter', ''))
    .filter((path) => !path.includes(':') && path !== '/live');
  expect(reads).toEqual(expect.arrayContaining(['/xp', '/feed', '/sessions/week']));
  const holdsNothingOfHers = async (person: typeof lead, memberId: string, own: number) => {
    for (const path of [...reads, `/people/${alma}`]) {
      const body = await (await person.get(path)).text();
      expect(body, path).not.toMatch(/"kind":"focus"|"kind":"correction"|"xp":13\b/);
      // The chapter's history tells its leads the corrections a lead made, and nothing else of her.
      if (path === '/settings') expect(body.match(/Okapi/g)).toHaveLength(2);
      else expect(body, path).not.toMatch(/Okapi/);
    }
    expect(await person.history()).toEqual({ memberId, xp: own, entries: [], next: null });
  };
  expect((await one.ledger()).xp).toBe(13);
  // Anton's own history has his task: read apart, since it is an entry, and his.
  expect((await two.ledger()).entries).toEqual(['task-approved 25']);
  await holdsNothingOfHers(lead, asta, 0);
  await evictDurableObject(store());
  await holdsNothingOfHers(lead, asta, 0);
  for (const path of [...reads, `/people/${alma}`])
    expect(await (await two.get(path)).text(), path).not.toMatch(/Okapi|"kind":"focus"|"xp":13\b/);
});
