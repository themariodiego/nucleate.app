import { env } from 'cloudflare:workers';
import { beforeEach, expect, it, vi } from 'vitest';
import { levelOf, progressSchema } from '@nucleate/shared/progress';
import { rankSchema, type NewSeason } from '@nucleate/shared/rank';
import { clock } from '../clock';
import worker from '../index';

// Rank's seasons (story 8.4). The clock is the server's one clock, which these tests set. Alpha is
// on UTC and starts with one award, Anton's task, approved on Monday 23 March 2037, before any
// season. Its lead, Asta, gives the rest of the XP here by her corrections.

const origin = 'https://nucleate.test';
const minute = 60_000;
const [thursday, friday] = ['2037-03-26T09:00:00Z', '2037-03-27T09:00:00Z'];
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
const [alma, agnes, aksel] = [idOf('member1'), idOf('member3'), idOf('coordinator')];
const at = (moment: string | number) => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(moment));
};
/** A season from Thursday 26 March for a month, under an id of its own. */
const season = (more: Partial<NewSeason> = {}): NewSeason => ({
  id: crypto.randomUUID(),
  name: 'Spring push',
  first: '2037-03-26',
  last: '2037-04-25',
  ...more,
});

/** A browser signed in as one of Alpha's demo people, and what it asks of Rank's seasons. */
async function signedIn(person: string) {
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
  const send = (path: string, body?: unknown, method = 'POST') =>
    ask('/api/c/alpha' + path, { method, headers, body: JSON.stringify(body ?? {}) });
  const get = (path: string) => ask('/api/c/alpha' + path, { headers });
  const rank = async () => rankSchema.parse(await (await get('/rank')).json());
  return {
    send,
    get,
    rank,
    start: (asked: unknown) => send('/rank/seasons', asked),
    end: (id: string) => send(`/rank/seasons/${id}/end`),
    /** Each season, newest first, as it reads: its name, days and state, the asker's own XP and place, and its rows. */
    async seasons() {
      const { seasons, listed } = await rank();
      return seasons.map(({ name, first, last, state, xp, place, top, around }) => ({
        season: `${name} ${first} ${last} ${state}`,
        listed,
        xp,
        place,
        rows: [...top, ...around].map(({ place, member, xp }) => `${place} ${member.name} ${xp}`),
      }));
    },
    /** Days pass in Alpha, as the local app's tests ask it, with the seed token. */
    daysPass: (days: number) =>
      ask('/api/demo/c/alpha/days-pass', {
        method: 'POST',
        headers: { ...headers, ...seed },
        body: JSON.stringify({ days }),
      }),
    give: (member: string, xp: number) =>
      send(
        `/people/${member}/xp-corrections/${crypto.randomUUID()}`,
        { xp, reason: 'Ran the stand' },
        'PUT',
      ),
  };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  at(thursday);
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

it('lets a lead start a season with a name and dates, one at a time, and end it, and nobody else', async () => {
  const [asta, one] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  const spring = season();
  expect((await asta.rank()).seasons).toEqual([]);

  // Nobody but a lead starts one, by the one permissions function.
  expect((await one.start(spring)).status).toBe(403);
  // Words it cannot be: no name, the last day before the first, longer than a year, a name too long.
  for (const wrong of [
    { name: '   ' },
    { last: '2037-03-25' },
    { last: '2038-03-27' },
    { name: 'A'.repeat(41) },
    { first: '2037-02-30' },
    { first: '' },
    // The day after the last is where it ends: one the calendar has (review 1, once a 500).
    { first: '9999-12-01', last: '9999-12-31' },
  ])
    expect((await asta.start(season(wrong))).status, JSON.stringify(wrong)).toBe(400);
  // Its first day is today or later, by the chapter's clock.
  const past = await asta.start(season({ first: '2037-03-25' }));
  expect([past.status, await past.json()]).toEqual([409, { refused: 'past' }]);

  expect((await asta.start(spring)).status).toBe(200);
  // Everybody is told it, at nought: Anton's task of Monday was approved before it.
  const running = {
    season: 'Spring push 2037-03-26 2037-04-25 running',
    listed: true,
    xp: 0,
    place: null,
    rows: [],
  };
  expect(await one.seasons()).toEqual([running]);
  // Sent twice, it is one season; under its id with other words, it is refused.
  expect((await asta.start(spring)).status).toBe(200);
  const changed = await asta.start({ ...spring, name: 'Spring drive' });
  expect([changed.status, await changed.json()]).toEqual([409, { refused: 'changed' }]);
  // One at a time: none starts while another has not ended, nor one that begins after it.
  for (const next of [season(), season({ first: '2037-05-01', last: '2037-05-31' })]) {
    const refused = await asta.start(next);
    expect([refused.status, await refused.json()]).toEqual([409, { refused: 'running' }]);
  }
  expect(await one.seasons()).toEqual([running]);

  // A lead ends it the next day: it ended that day, and ending it again is ending it once.
  at(friday);
  expect((await one.end(spring.id)).status).toBe(403);
  expect((await asta.end(crypto.randomUUID())).status).toBe(404);
  for (let twice = 0; twice < 2; twice++) {
    const ended = await asta.end(spring.id);
    expect(ended.status).toBe(200);
    expect(
      rankSchema.parse(await ended.json()).seasons.map(({ last, state }) => [last, state]),
    ).toEqual([['2037-03-27', 'ended']]);
  }
  // The next may start the same day.
  expect((await asta.start(season({ name: 'Summer push', first: '2037-03-27' }))).status).toBe(200);
  expect((await one.seasons()).map(({ season }) => season)).toEqual([
    'Summer push 2037-03-27 2037-04-25 running',
    'Spring push 2037-03-26 2037-03-27 ended',
  ]);
});

it('starts later where its first day is to come, and ends by itself when its last day is over', async () => {
  const asta = await signedIn('alpha.lead');
  const later = season({ first: '2037-03-28', last: '2037-03-29' });
  expect((await asta.start(later)).status).toBe(200);
  expect((await asta.give(alma, 30)).status).toBe(200);
  expect((await asta.seasons())[0]).toMatchObject({
    season: 'Spring push 2037-03-28 2037-03-29 coming',
    rows: [],
  });

  at('2037-03-29T23:59:00Z');
  expect((await asta.give(agnes, 20)).status).toBe(200);
  expect((await asta.seasons())[0]?.rows).toEqual(['1 Agnes Example 20']);
  at('2037-03-30T00:00:00Z');
  expect((await asta.give(agnes, 50)).status).toBe(200);
  expect((await asta.seasons())[0]).toMatchObject({
    season: 'Spring push 2037-03-28 2037-03-29 ended',
    rows: ['1 Agnes Example 20'],
  });
  // Ended by its days, the next may start; one ended before its first day counted nothing, and
  // reads as begun and ended today, not as a day to come that is final (review 1).
  const next = season({ first: '2037-04-01' });
  expect((await asta.start(next)).status).toBe(200);
  expect((await asta.end(next.id)).status).toBe(200);
  expect((await asta.seasons())[0]).toMatchObject({
    season: 'Spring push 2037-03-30 2037-03-30 ended',
    rows: [],
  });
  expect((await asta.start(season({ first: '2037-03-30' }))).status).toBe(200);
});

it('reads a season’s days by the chapter’s calendar, where its date is not UTC’s (review 1)', async () => {
  const asta = await signedIn('alpha.lead');
  expect((await asta.send('/settings', { timeZone: 'Pacific/Kiritimati' }, 'PATCH')).status).toBe(
    200,
  );
  // Noon in UTC on Thursday is two in the morning of Friday 27 March in Kiritimati.
  at('2037-03-26T12:00:00Z');
  const past = await asta.start(season({ first: '2037-03-26', last: '2037-03-28' }));
  expect([past.status, await past.json()]).toEqual([409, { refused: 'past' }]);
  const friday = season({ first: '2037-03-27', last: '2037-03-28' });
  expect((await asta.start(friday)).status).toBe(200);
  expect((await asta.seasons())[0]?.season).toBe('Spring push 2037-03-27 2037-03-28 running');
  // It ends where Sunday 29 March begins in Kiritimati: ten in the morning of Saturday in UTC.
  at('2037-03-28T09:59:00Z');
  expect((await asta.seasons())[0]?.season).toMatch(/ running$/);
  at('2037-03-28T10:00:00Z');
  expect((await asta.seasons())[0]?.season).toMatch(/ ended$/);
  // Ended by a lead, its last day is that day in Kiritimati: Monday 30 March, Sunday in UTC.
  const next = season({ name: 'Summer push', first: '2037-03-29', last: '2037-04-30' });
  expect((await asta.start(next)).status).toBe(200);
  at('2037-03-29T12:00:00Z');
  expect((await asta.end(next.id)).status).toBe(200);
  expect((await asta.seasons())[0]?.season).toBe('Summer push 2037-03-29 2037-03-30 ended');
});

it('ends a begun season no earlier than its first day, where a new time zone’s date is behind it (review 2)', async () => {
  const asta = await signedIn('alpha.lead');
  expect((await asta.send('/settings', { timeZone: 'Pacific/Kiritimati' }, 'PATCH')).status).toBe(
    200,
  );
  // Two in the morning of Friday 27 March in Kiritimati: it begins at once.
  at('2037-03-26T12:00:00Z');
  const friday = season({ first: '2037-03-27', last: '2037-03-28' });
  expect((await asta.start(friday)).status).toBe(200);
  expect((await asta.seasons())[0]?.season).toMatch(/ running$/);
  // In London it is noon on Thursday 26 March, the day before its first: ended, it ran that day.
  expect((await asta.send('/settings', { timeZone: 'Europe/London' }, 'PATCH')).status).toBe(200);
  expect((await asta.end(friday.id)).status).toBe(200);
  expect((await asta.seasons())[0]?.season).toBe('Spring push 2037-03-27 2037-03-27 ended');
});

it('keeps an ended season’s final board, starts the next at nought, and levels carry on', async () => {
  const [asta, one] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  const spring = season();
  expect((await asta.start(spring)).status).toBe(200);
  for (const [who, xp] of [
    [alma, 60],
    [agnes, 40],
  ] as const)
    expect((await asta.give(who, xp)).status).toBe(200);
  at(friday);
  expect((await asta.end(spring.id)).status).toBe(200);
  expect((await asta.start(season({ name: 'Summer push', first: '2037-03-27' }))).status).toBe(200);
  at('2037-03-27T10:00:00Z');
  expect((await asta.give(alma, 10)).status).toBe(200);

  const kept = {
    season: 'Spring push 2037-03-26 2037-03-27 ended',
    listed: true,
    xp: 60,
    place: 1,
    rows: ['1 Alma Example 60', '2 Agnes Example 40'],
  };
  const summer = {
    season: 'Summer push 2037-03-27 2037-04-25 running',
    listed: true,
    xp: 10,
    place: 1,
    rows: ['1 Alma Example 10'],
  };
  expect(await one.seasons()).toEqual([summer, kept]);

  // Nothing changes the final board: XP given after it, a new time zone, days that pass.
  expect((await asta.give(agnes, 50)).status).toBe(200);
  expect((await asta.send('/settings', { timeZone: 'Pacific/Kiritimati' }, 'PATCH')).status).toBe(
    200,
  );
  expect((await asta.daysPass(3)).status).toBe(204);
  const aged = { season: 'Spring push 2037-03-23 2037-03-24 ended', xp: 60, rows: kept.rows };
  expect((await one.seasons())[1]).toMatchObject(aged);

  // A level is read from all the XP Alma holds, not the season's: 70, level 2.
  const progress = progressSchema.parse(await (await one.get('/progress')).json());
  expect([progress.xp, levelOf(progress.xp).level]).toEqual([70, 2]);
});

it('lists on a season’s board, live or kept, only who is on Rank now: whoever leaves it or is removed leaves no gap', async () => {
  const asta = await signedIn('alpha.lead');
  const spring = season();
  expect((await asta.start(spring)).status).toBe(200);
  for (const [who, xp] of [
    [alma, 30],
    [agnes, 20],
    [aksel, 10],
  ] as const)
    expect((await asta.give(who, xp)).status).toBe(200);
  const [one, three] = [await signedIn('alpha.member1'), await signedIn('alpha.member3')];
  const rowsOf = async (reader: typeof one) => (await reader.seasons()).map(({ rows }) => rows);
  expect(await rowsOf(one)).toEqual([
    ['1 Alma Example 30', '2 Agnes Example 20', '3 Aksel Example 10'],
  ]);

  // Agnes leaves Rank while it runs, then after it ended: off the board, and told her own XP alone.
  expect((await three.send('/rank/choice', { takingPart: false }, 'PUT')).status).toBe(200);
  expect(await rowsOf(one)).toEqual([['1 Alma Example 30', '2 Aksel Example 10']]);
  at(friday);
  expect((await asta.end(spring.id)).status).toBe(200);
  expect(await rowsOf(one)).toEqual([['1 Alma Example 30', '2 Aksel Example 10']]);
  expect(await three.seasons()).toEqual([
    {
      season: 'Spring push 2037-03-26 2037-03-27 ended',
      listed: false,
      xp: 20,
      place: null,
      rows: [],
    },
  ]);
  // Back on Rank, she is on its kept board again, with what she earned in it.
  expect((await three.send('/rank/choice', { takingPart: true }, 'PUT')).status).toBe(200);
  expect(await rowsOf(one)).toEqual([
    ['1 Alma Example 30', '2 Agnes Example 20', '3 Aksel Example 10'],
  ]);
  // Removed, Aksel is on no board: nothing of a season names him.
  expect((await asta.send(`/people/${aksel}`, { status: 'removed' }, 'PATCH')).status).toBe(200);
  expect(await rowsOf(one)).toEqual([['1 Alma Example 30', '2 Agnes Example 20']]);
});

it('leaves focus time’s XP out: nothing a lead or another member reads of a season, live or kept, changes when a member earns it', async () => {
  const [asta, agnesReads, almaHerself] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member3'),
    await signedIn('alpha.member1'),
  ];
  const spring = season();
  expect((await asta.start(spring)).status).toBe(200);
  expect((await asta.give(alma, 25)).status).toBe(200);
  const readers = [asta, agnesReads];
  const seasonsRead = async () =>
    Promise.all(readers.map(async (reader) => (await reader.rank()).seasons));
  const before = await seasonsRead();
  const ownBefore = await almaHerself.seasons();

  // An hour of focus, which is 6 XP, in two sessions in the season, neither shared.
  for (const minutes of [35, 25]) {
    const id = crypto.randomUUID();
    const session = { id, label: 'Draft the partner email', taskId: null, minutes: null };
    expect((await almaHerself.send('/sessions', session)).status).toBe(201);
    at(clock.now().getTime() + minutes * minute);
    const record = { done: 'Drafted it', share: false };
    expect((await almaHerself.send(`/sessions/${id}/end`, { record })).status).toBe(200);
  }
  // Live: what the lead and Agnes read of the season is as it was, and so is Alma's own figure.
  expect(await seasonsRead()).toEqual(before);
  expect(await almaHerself.seasons()).toEqual(ownBefore);
  expect(ownBefore[0]).toMatchObject({ xp: 25, place: 1 });

  // Kept: ended, its final board tells no more.
  expect((await asta.end(spring.id)).status).toBe(200);
  const ended = { state: 'ended', last: '2037-03-26' };
  expect(await seasonsRead()).toEqual(
    before.map((read) => read.map((one) => ({ ...one, ...ended }))),
  );
});

it('never silently exposes unchosen members on past or running season boards when switching to opt-out (Epic 8 M1)', async () => {
  const asta = await signedIn('alpha.lead');
  const [one, three] = [await signedIn('alpha.member1'), await signedIn('alpha.member3')];

  // Chapter runs a season while leaderboard is opt-in: Alma explicitly opts in; Agnes leaves default (off).
  expect((await asta.send('/settings', { leaderboard: 'opt-in' }, 'PATCH')).status).toBe(200);
  const spring = season();
  expect((await asta.start(spring)).status).toBe(200);
  expect((await asta.give(alma, 30)).status).toBe(200);
  expect((await asta.give(agnes, 25)).status).toBe(200);
  expect((await one.send('/rank/choice', { takingPart: true }, 'PUT')).status).toBe(200);
  at(friday);
  expect((await asta.end(spring.id)).status).toBe(200);

  // Switching to opt-out after the season ended MUST NOT retroactively reveal Agnes on the kept season board.
  expect((await asta.send('/settings', { leaderboard: 'opt-out' }, 'PATCH')).status).toBe(200);
  expect((await one.seasons())[0]?.rows).toEqual(['1 Alma Example 30']);
  expect(await three.seasons()).toEqual([
    {
      season: 'Spring push 2037-03-26 2037-03-27 ended',
      listed: false,
      xp: 25,
      place: null,
      rows: [],
    },
  ]);
});
