import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it, vi } from 'vitest';
import { publicationSchema } from '@nucleate/shared';
import { focusSchema, weekSchema, type WeekDay } from '@nucleate/shared/focus';
import { homeSnapshotSchema } from '@nucleate/shared/home';
import type { ChapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import worker from '../index';

// A member's own week (story 7.4): their goal, and this week and the last day by day, as their
// chapter counts a week. Nobody else is told any of it. The clock is the server's one clock,
// which these tests set: nothing here waits.

const origin = 'https://nucleate.test';
const minute = 60_000;
/** A Thursday. Alpha is on UTC with weeks from Monday, so its week began on 23 March. */
const thursday = '2037-03-26T09:00:00Z';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
/** Sets the server's clock. */
const at = (moment: string | number) => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(moment));
};
const nothing = (date: string): WeekDay => ({ date, focusMinutes: 0, tasksDone: 0, xp: 0 });

/** A browser signed in as a demo person, and what it asks about its week. */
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
  return {
    headers,
    send,
    get: (path: string, more: Record<string, string> = {}) =>
      ask(to + path, { headers: { ...headers, ...more } }),
    week: async () =>
      weekSchema.parse(await (await ask(`${to}/sessions/week`, { headers })).json()),
    goal: (hours: unknown, more: Record<string, string> = {}) =>
      send('/sessions/goal', { hours }, 'PUT', more),
    /**
     * Records a session that starts now and is worked so many seconds, and leaves the clock at
     * its end. Its id, for what it published if it was shared.
     */
    worked: async (seconds: number, label = 'Draft the partner email', share = false) => {
      const id = crypto.randomUUID();
      const started = await send('/sessions', { id, label, taskId: null, minutes: null });
      expect(started.status).toBe(201);
      at(clock.now().getTime() + seconds * 1000);
      const record = seconds >= 300 ? { done: `Done: ${label}`, share } : undefined;
      expect((await send(`/sessions/${id}/end`, { record })).status).toBe(200);
      return id;
    },
  };
}

const store = () => env.CHAPTER.getByName('demo-alpha');
/** The goals Alpha's store keeps, by member. */
const goals = () =>
  runInDurableObject(store(), (_: ChapterStore, { storage }) =>
    storage.sql
      .exec<{ member_id: string; hours: number }>('SELECT * FROM weekly_goals ORDER BY member_id')
      .toArray(),
  );

beforeEach(async () => {
  vi.restoreAllMocks();
  at(thursday);
  const reset = await ask('/api/demo/reset', { method: 'POST', headers: seed });
  expect(reset.status).toBe(204);
});

it('starts every member’s goal at two hours, and keeps the one a member sets, for them alone', async () => {
  const [alma, anton] = [await signedIn('alpha.member1'), await signedIn('alpha.member2')];
  expect((await alma.week()).goalHours).toBe(2);
  expect(await goals()).toEqual([]);

  const set = await alma.goal(5);
  expect(set.status).toBe(200);
  expect(weekSchema.parse(await set.json())).toMatchObject({
    memberId: idOf('member1'),
    goalHours: 5,
  });
  expect((await anton.week()).goalHours).toBe(2);
  // Set twice is set once, and a new goal takes the old one's place.
  expect((await alma.goal(5)).status).toBe(200);
  expect((await alma.goal(40)).status).toBe(200);
  expect(await goals()).toEqual([{ member_id: idOf('member1'), hours: 40 }]);

  await evictDurableObject(store());
  expect((await alma.week()).goalHours).toBe(40);
  expect((await anton.week()).goalHours).toBe(2);
});

it('takes a goal of whole hours from one to forty and nothing else, from the member the tab was opened as', async () => {
  const alma = await signedIn('alpha.member1');
  for (const hours of [0, 41, 2.5, -3, '3', null])
    expect((await alma.goal(hours)).status, String(hours)).toBe(400);
  for (const body of [{}, { hours: 3, memberId: idOf('member2') }, { goalHours: 3 }])
    expect((await alma.send('/sessions/goal', body, 'PUT')).status, JSON.stringify(body)).toBe(400);
  expect((await alma.goal(3, { 'X-Expected-Member': idOf('member2') })).status).toBe(412);
  expect((await alma.get('/sessions/week', { 'X-Expected-Member': idOf('member2') })).status).toBe(
    412,
  );
  expect(await goals()).toEqual([]);
  expect((await alma.goal(3, { 'X-Expected-Member': idOf('member1') })).status).toBe(200);

  const signedOut = { Origin: origin, 'Content-Type': 'application/json' };
  expect((await ask('/api/c/alpha/sessions/week', { headers: signedOut })).status).toBe(401);
  const put = { method: 'PUT', headers: signedOut, body: JSON.stringify({ hours: 9 }) };
  expect((await ask('/api/c/alpha/sessions/goal', put)).status).toBe(401);
  expect(await goals()).toEqual([{ member_id: idOf('member1'), hours: 3 }]);
});

it('tells a member this week and last week day by day: focus time, tasks done and XP', async () => {
  const [anton, alma, lead] = [
    await signedIn('alpha.member2'),
    await signedIn('alpha.member1'),
    await signedIn('alpha.lead'),
  ];
  // The demo chapter starts with a task of Anton's approved three days ago, for 25 XP.
  const week = await anton.week();
  expect(week).toMatchObject({ memberId: idOf('member2'), today: '2037-03-26' });
  expect(week.thisWeek.map(({ date }) => date)).toEqual([
    ...['2037-03-23', '2037-03-24', '2037-03-25', '2037-03-26'],
    ...['2037-03-27', '2037-03-28', '2037-03-29'],
  ]);
  expect(week.thisWeek[0]).toEqual({ date: '2037-03-23', focusMinutes: 0, tasksDone: 1, xp: 25 });
  expect(week.thisWeek.slice(1)).toEqual(week.thisWeek.slice(1).map(({ date }) => nothing(date)));
  expect(week.lastWeek.map(({ date }) => date).at(0)).toBe('2037-03-16');
  expect(week.lastWeek).toEqual(week.lastWeek.map(({ date }) => nothing(date)));

  // Fifty minutes on Thursday. A session counts in whole minutes, as a shared one is told, so
  // two of five and a half minutes are ten; one under five minutes is not recorded; and one
  // that is still running counts nothing yet. Since story 8.1 the day's hour of focus time is
  // 6 XP on the day its sessions ended, which is the same Thursday.
  await anton.worked(50 * 60);
  await anton.worked(330);
  await anton.worked(330);
  await anton.worked(299);
  const running = { id: crypto.randomUUID(), label: 'Still at it', taskId: null, minutes: 25 };
  expect((await anton.send('/sessions', running)).status).toBe(201);
  at(clock.now().getTime() + 20 * minute);
  expect((await anton.week()).thisWeek[3]).toEqual({
    ...nothing('2037-03-26'),
    focusMinutes: 60,
    xp: 6,
  });

  // Alma finishes a task on Friday and the lead approves it within two days: the task and its
  // 25 XP are hers on the day of the approval, and the lead's 5 XP for a fast review are no task.
  at('2037-03-27T10:00:00Z');
  expect((await alma.send('/tasks/demo-alpha-task-1/claim', {})).status).toBe(200);
  const handIn = { note: 'Done, as asked.', links: ['https://example.com/proof'] };
  expect((await alma.send('/tasks/demo-alpha-task-1/submit', handIn)).status).toBe(200);
  at('2037-03-28T10:00:00Z');
  expect((await lead.send('/tasks/demo-alpha-task-1/approve', {})).status).toBe(200);
  expect((await alma.week()).thisWeek[5]).toEqual({
    ...nothing('2037-03-28'),
    tasksDone: 1,
    xp: 25,
  });
  expect((await lead.week()).thisWeek[5]).toEqual({ ...nothing('2037-03-28'), xp: 5 });

  // On Monday a new week begins: all of that is last week, day for day, and this week is empty.
  at('2037-03-30T00:00:00Z');
  const next = await anton.week();
  expect(next.today).toBe('2037-03-30');
  expect(next.thisWeek).toEqual(next.thisWeek.map(({ date }) => nothing(date)));
  expect(
    next.lastWeek.map(({ focusMinutes, tasksDone, xp }) => [focusMinutes, tasksDone, xp]),
  ).toEqual([
    [0, 1, 25],
    [0, 0, 0],
    [0, 0, 0],
    [60, 0, 6],
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ]);
  // And a week later it is told no more.
  at('2037-04-06T00:00:00Z');
  expect((await anton.week()).lastWeek).toEqual(next.thisWeek);
});

it('counts a week by the chapter’s own clock and from the day its weeks start on', async () => {
  const [alma, lead] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  const settings = { timeZone: 'Europe/Copenhagen', weekStart: 'sunday' };
  expect((await lead.send('/settings', settings, 'PATCH')).status).toBe(200);
  // A quarter to midnight on Saturday in Copenhagen, where it is 22:45 by UTC: fifty minutes
  // that end on Sunday are Saturday's, the day the session started. Their 5 XP (story 8.1) are
  // Sunday's, the day of the award, as every entry of the ledger counts on its own day.
  at('2037-03-28T22:45:00Z');
  await alma.worked(50 * 60);
  // Sunday there is the day the clocks go forward, and the first day of a week from Sunday.
  const sunday = await alma.week();
  expect(sunday.today).toBe('2037-03-29');
  expect(sunday.thisWeek[0]).toEqual({ ...nothing('2037-03-29'), xp: 5 });
  expect(sunday.thisWeek.slice(1)).toEqual(
    sunday.thisWeek.slice(1).map(({ date }) => nothing(date)),
  );
  expect(sunday.lastWeek[6]).toEqual({ ...nothing('2037-03-28'), focusMinutes: 50 });
  // Sunday evening at 23:30 there is 21:30 by UTC, in summer time: still Sunday's. Its ten
  // minutes make an hour of sessions that ended on Sunday: 1 XP more, 6 for the day.
  at('2037-03-29T21:30:00Z');
  await alma.worked(10 * 60);
  expect((await alma.week()).thisWeek[0]).toEqual({
    ...nothing('2037-03-29'),
    focusMinutes: 10,
    xp: 6,
  });
  // With weeks from Monday again, both days are in the week that began on 23 March.
  expect((await lead.send('/settings', { weekStart: 'monday' }, 'PATCH')).status).toBe(200);
  const fromMonday = await alma.week();
  expect(fromMonday.thisWeek.map(({ focusMinutes }) => focusMinutes)).toEqual([
    0, 0, 0, 0, 0, 50, 10,
  ]);
});

it('tells nobody else a member’s focus time, goal or week: no member, no lead, in no answer of the chapter, also after the store has slept', async () => {
  const [alma, anton, lead] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.lead'),
  ];
  expect((await alma.goal(7)).status).toBe(200);
  await alma.worked(37 * 60, 'Zebra crossing notes');
  const shared = await alma.worked(12 * 60, 'Okapi enclosure plan', true);
  expect((await alma.week()).thisWeek[3]).toEqual({
    ...nothing('2037-03-26'),
    focusMinutes: 49,
    xp: 4,
  });

  // Every address of the chapter that is read without naming one thing, and the two that name
  // her: her page among the people, and the session she shared.
  const reads = worker.routes
    .filter(({ method, path }) => method === 'GET' && path.startsWith('/api/c/:chapter/'))
    .map(({ path }) => path.replace('/api/c/:chapter', ''))
    .filter((path) => !path.includes(':'));
  expect(reads).toContain('/sessions/week');
  expect(reads).toContain('/home');
  const hers = [`/people/${idOf('member1')}`, `/feed/publications/session-${shared}`];
  const toldTo = async (person: typeof lead) => {
    const told: Record<string, string> = {};
    for (const path of [...new Set([...reads, ...hers])])
      told[path] = await (await person.get(path)).text();
    return told;
  };
  const holdsNothingOfHers = async (person: typeof lead, own: Partial<WeekDay>[]) => {
    const told = await toldTo(person);
    for (const [path, body] of Object.entries(told)) {
      // The session she kept to herself: neither what it was on nor what she got done.
      expect(body, path).not.toMatch(/Zebra/);
      // Nothing of anybody's goal, week or focus time outside the asker's own week and Home summary.
      if (path !== '/sessions/week' && path !== '/home') {
        expect(body, path).not.toMatch(/goalHours|focusMinutes/);
      }
    }
    // Their own week and Home summary are strictly their own: their goal, and what they did themselves.
    const week = weekSchema.parse(JSON.parse(told['/sessions/week'] ?? ''));
    expect(week.goalHours).toBe(2);
    expect(week.thisWeek.map(({ focusMinutes }) => focusMinutes)).toEqual(
      own.map(({ focusMinutes }) => focusMinutes ?? 0),
    );
    const home = homeSnapshotSchema.parse(JSON.parse(told['/home'] ?? ''));
    expect(home.memberId).not.toBe(idOf('member1'));
    expect(home.week.goalHours).toBe(2);
    expect(home.week.focusMinutes).toBe(
      own.reduce((sum, { focusMinutes }) => sum + (focusMinutes ?? 0), 0),
    );
    // Of her page: who she is, and no number of minutes or hours.
    expect(told[hers[0] ?? '']).toContain('Alma Example');
    expect(told[hers[0] ?? '']).not.toMatch(/minutes|hours|seconds/i);
    // The session she shared tells that one session: its line, what it was on and its 12
    // minutes, not the 49 of her day.
    const publication = publicationSchema.parse(JSON.parse(told[hers[1] ?? ''] ?? ''));
    expect(publication).toMatchObject({
      title: 'Done: Okapi enclosure plan',
      body: 'Okapi enclosure plan',
      minutes: 12,
    });
    expect(focusSchema.parse(JSON.parse(told['/sessions'] ?? '')).session).toBeNull();
  };
  const noDays = Array.from({ length: 7 }, () => ({}));
  await holdsNothingOfHers(lead, noDays);
  await holdsNothingOfHers(anton, noDays);

  await evictDurableObject(store());
  await holdsNothingOfHers(lead, noDays);
  await holdsNothingOfHers(anton, noDays);
  expect((await alma.week()).goalHours).toBe(7);
});

it('keeps each chapter on its own: a member of another chapter gets no week and sets no goal here', async () => {
  const [alma, birk] = [await signedIn('alpha.member1'), await signedIn('beta.member1')];
  expect((await alma.goal(7)).status).toBe(200);
  await alma.worked(37 * 60);

  // Asked at Alpha's address, Beta's member is answered as at an address of no chapter.
  const asAt = (chapter: string) =>
    ask(`/api/c/${chapter}/sessions/week`, { headers: birk.headers });
  const [refused, nowhere] = [await asAt('alpha'), await asAt('nowhere')];
  expect([refused.status, nowhere.status]).toEqual([404, 404]);
  expect(await refused.text()).toBe(await nowhere.text());
  const put = { method: 'PUT', headers: birk.headers, body: JSON.stringify({ hours: 9 }) };
  expect((await ask('/api/c/alpha/sessions/goal', put)).status).toBe(404);
  expect(await goals()).toEqual([{ member_id: idOf('member1'), hours: 7 }]);
  // In his own chapter his week is his own, with nothing of Alpha's in it.
  const his = await birk.week();
  expect(his.goalHours).toBe(2);
  expect(his.thisWeek.map(({ focusMinutes }) => focusMinutes)).toEqual([0, 0, 0, 0, 0, 0, 0]);
});

it('forgets a removed member’s goal with their sessions, and answers a paused member nothing', async () => {
  const [alma, lead] = [await signedIn('alpha.member1'), await signedIn('alpha.lead')];
  expect((await alma.goal(7)).status).toBe(200);
  const change = (status: string) => lead.send(`/people/${idOf('member1')}`, { status }, 'PATCH');
  expect((await change('paused')).status).toBe(200);
  expect((await alma.get('/sessions/week')).status).toBe(404);
  expect((await alma.goal(9)).status).toBe(404);
  expect(await goals()).toEqual([{ member_id: idOf('member1'), hours: 7 }]);
  expect((await change('removed')).status).toBe(200);
  expect(await goals()).toEqual([]);
});
