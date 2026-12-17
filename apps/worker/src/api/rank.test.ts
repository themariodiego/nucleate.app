import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it, vi } from 'vitest';
import { rankSchema } from '@nucleate/shared/rank';
import { weekSchema } from '@nucleate/shared/focus';
import { clock } from '../clock';
import worker from '../index';

// The weekly board, Rank (story 8.2). The clock is the server's one clock, which these tests set.
// Alpha is on UTC with weeks from Monday until a test says otherwise, and starts with one award:
// Anton's task, approved on the Monday of the week, for 25 XP. Its lead, Asta, gives the rest of
// the XP here by her corrections.

const origin = 'https://nucleate.test';
const minute = 60_000;
const thursday = '2037-03-26T09:00:00Z';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
const [alma, agnes, aksel] = [idOf('member1'), idOf('member3'), idOf('coordinator')];
const at = (moment: string | number) => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(moment));
};

/** A browser signed in as one of Alpha's demo people, and what it asks of Rank. */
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
  const send = (path: string, body: unknown, method = 'POST') =>
    ask('/api/c/alpha' + path, { method, headers, body: JSON.stringify(body) });
  const get = (path: string) => ask('/api/c/alpha' + path, { headers });
  return {
    send,
    get,
    rank: async () => rankSchema.parse(await (await get('/rank')).json()),
    choose: (takingPart: boolean) => send('/rank/choice', { takingPart }, 'PUT'),
    /** Rank's two boards as they read: each row's place, name and XP, and the asker's own. */
    async board(week: 'thisWeek' | 'lastWeek' = 'thisWeek') {
      const { [week]: board, listed } = await this.rank();
      const rows = [...board.top, ...board.around].map(
        ({ place, member, xp }) => `${place} ${member.name} ${xp}`,
      );
      return { listed, xp: board.xp, place: board.place, shared: board.shared, rows };
    },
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

it('ranks the week’s XP from the chapter’s first day, by its clock, and equal XP shares a place', async () => {
  const asta = await signedIn('alpha.lead');
  for (const [who, xp] of [
    [alma, 25],
    [agnes, 40],
    [aksel, 10],
  ] as const)
    expect((await asta.give(who, xp)).status).toBe(200);

  const one = await signedIn('alpha.member1');
  expect(await one.board()).toEqual({
    listed: true,
    xp: 25,
    place: 2,
    shared: true,
    rows: ['1 Agnes Example 40', '2 Alma Example 25', '2 Anton Example 25', '4 Aksel Example 10'],
  });
  const rank = await one.rank();
  expect([rank.thisWeek.first, rank.lastWeek.first, rank.weekStart]).toEqual([
    '2037-03-23',
    '2037-03-16',
    'monday',
  ]);
  expect(await one.board('lastWeek')).toMatchObject({ xp: 0, place: null, rows: [] });

  // From Thursday, the week is today's: Anton's Monday is last week's, alone at the top there.
  expect((await asta.send('/settings', { weekStart: 'thursday' }, 'PATCH')).status).toBe(200);
  expect((await one.board()).rows).toEqual([
    '1 Agnes Example 40',
    '2 Alma Example 25',
    '3 Aksel Example 10',
  ]);
  expect((await one.board('lastWeek')).rows).toEqual(['1 Anton Example 25']);

  // A moment before Thursday's midnight in UTC is Thursday already in Copenhagen.
  at('2037-03-25T23:30:00Z');
  expect((await asta.give(agnes, 5)).status).toBe(200);
  at(thursday);
  expect((await one.board()).rows[0]).toBe('1 Agnes Example 40');
  expect((await asta.send('/settings', { timeZone: 'Europe/Copenhagen' }, 'PATCH')).status).toBe(
    200,
  );
  expect((await one.board()).rows[0]).toBe('1 Agnes Example 45');
});

it('leaves focus time’s XP out: nothing a lead or another member reads changes when a member earns it', async () => {
  const [asta, agnesReads, almaHerself] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member3'),
    await signedIn('alpha.member1'),
  ];
  expect((await asta.give(alma, 25)).status).toBe(200);
  const paths = ['/rank', '/feed', '/people', `/people/${alma}`, '/sessions/working'];
  const everything = async () =>
    Promise.all(
      [asta, agnesReads].flatMap((reader) =>
        paths.map(async (path) => `${path} ${await (await reader.get(path)).text()}`),
      ),
    );
  const before = await everything();
  const ownBefore = await almaHerself.board();

  // An hour of focus, which is 6 XP, ended in two sessions this week, neither shared.
  for (const minutes of [35, 25]) {
    const id = crypto.randomUUID();
    const session = { id, label: 'Draft the partner email', taskId: null, minutes: null };
    expect((await almaHerself.send('/sessions', session)).status).toBe(201);
    at(clock.now().getTime() + minutes * minute);
    const record = { done: 'Drafted it', share: false };
    expect((await almaHerself.send(`/sessions/${id}/end`, { record })).status).toBe(200);
  }
  const week = weekSchema.parse(await (await almaHerself.get('/sessions/week')).json());
  expect(week.thisWeek.reduce((sum, day) => sum + day.xp, 0)).toBe(31);

  at(thursday);
  expect(await everything()).toEqual(before);
  // Her own place is told her by the same figure as everybody else's.
  expect(await almaHerself.board()).toEqual(ownBefore);
  expect(ownBefore).toMatchObject({ xp: 25, place: 1, shared: true });
});

it('follows the chapter’s setting, and whoever is not taking part is not listed and is told only their own XP', async () => {
  const asta = await signedIn('alpha.lead');
  expect((await asta.give(alma, 30)).status).toBe(200);
  const [one, three] = [await signedIn('alpha.member1'), await signedIn('alpha.member3')];

  // Everyone, with an opt-out: Alma leaves.
  expect((await one.choose(false)).status).toBe(200);
  expect(await one.board()).toEqual({
    listed: false,
    xp: 30,
    place: null,
    shared: false,
    rows: [],
  });
  expect((await one.rank()).choice).toBe(false);
  expect((await three.board()).rows).toEqual(['1 Anton Example 25']);

  // Only members who opt in: nobody until they do, Alma included, who left before.
  expect((await asta.send('/settings', { leaderboard: 'opt-in' }, 'PATCH')).status).toBe(200);
  expect(await three.board()).toMatchObject({ listed: false, rows: [] });
  expect((await one.choose(true)).status).toBe(200);
  expect(await one.board()).toMatchObject({ listed: true, place: 1, rows: ['1 Alma Example 30'] });
  expect((await three.choose(true)).status).toBe(200);
  expect(await three.board()).toMatchObject({
    listed: true,
    place: null,
    rows: ['1 Alma Example 30'],
  });

  // Off: nobody, whatever they chose, and each is told their own XP.
  expect((await asta.send('/settings', { leaderboard: 'off' }, 'PATCH')).status).toBe(200);
  expect(await one.board()).toEqual({
    listed: false,
    xp: 30,
    place: null,
    shared: false,
    rows: [],
  });
  expect((await one.rank()).leaderboard).toBe('off');

  // A choice is the member's own: a body that is no choice is refused.
  expect((await one.send('/rank/choice', { takingPart: 'yes' }, 'PUT')).status).toBe(400);
});

it('gives a week a correction took under nought no place, and says it as it is', async () => {
  const asta = await signedIn('alpha.lead');
  expect((await asta.give(alma, -10)).status).toBe(200);
  const one = await signedIn('alpha.member1');

  expect(await one.board()).toEqual({
    listed: true,
    xp: -10,
    place: null,
    shared: false,
    rows: ['1 Anton Example 25'],
  });
});

it('persists Leave me off for unchosen members when switching from opt-in or off to opt-out (Epic 8 M1)', async () => {
  const asta = await signedIn('alpha.lead');
  const [one, three] = [await signedIn('alpha.member1'), await signedIn('alpha.member3')];
  expect((await asta.give(alma, 30)).status).toBe(200);
  expect((await asta.give(agnes, 20)).status).toBe(200);

  // Switch to opt-in: neither Alma nor Agnes has made an explicit choice yet (both see Leave me off).
  expect((await asta.send('/settings', { leaderboard: 'opt-in' }, 'PATCH')).status).toBe(200);
  expect(await one.board()).toMatchObject({ listed: false, rows: [] });
  expect(await three.board()).toMatchObject({ listed: false, rows: [] });

  // Alma explicitly opts in; Agnes makes no choice.
  expect((await one.choose(true)).status).toBe(200);
  expect(await one.board()).toMatchObject({ listed: true, rows: ['1 Alma Example 30'] });

  // Lead switches back to opt-out: Alma stays listed, Agnes is NOT silently exposed!
  expect((await asta.send('/settings', { leaderboard: 'opt-out' }, 'PATCH')).status).toBe(200);
  expect(await one.board()).toMatchObject({ listed: true, rows: ['1 Alma Example 30'] });
  const agnesAfterOptIn = await three.rank();
  expect(agnesAfterOptIn.choice).toBe(false);
  expect(agnesAfterOptIn.listed).toBe(false);
  expect(await three.board()).toMatchObject({ listed: false, xp: 20, rows: [] });

  // Agnes can still explicitly opt in afterwards.
  expect((await three.choose(true)).status).toBe(200);
  expect(await three.board()).toMatchObject({
    listed: true,
    rows: ['1 Alma Example 30', '2 Agnes Example 20'],
  });

  // Also verify transition from 'off' -> 'opt-out' preserves Leave me off for unchosen members (e.g. Aksel).
  const coord = await signedIn('alpha.coordinator');
  expect((await asta.give(aksel, 15)).status).toBe(200);
  expect((await asta.send('/settings', { leaderboard: 'off' }, 'PATCH')).status).toBe(200);
  expect((await asta.send('/settings', { leaderboard: 'opt-out' }, 'PATCH')).status).toBe(200);
  const akselAfterOff = await coord.rank();
  expect(akselAfterOff.choice).toBe(false);
  expect(akselAfterOff.listed).toBe(false);
  expect(await one.board()).toMatchObject({
    listed: true,
    rows: ['1 Alma Example 30', '2 Agnes Example 20'],
  });
});

it('keeps a removed member off Rank if re-invited later until they explicitly opt back in (Epic 8 M1)', async () => {
  const asta = await signedIn('alpha.lead');
  const one = await signedIn('alpha.member1');
  expect((await asta.give(alma, 35)).status).toBe(200);
  expect(await one.board()).toMatchObject({
    listed: true,
    rows: ['1 Alma Example 35', '2 Anton Example 25'],
  });

  // Remove Alma (she previously had no explicit opt-out row or was on Rank).
  expect((await asta.send(`/people/${alma}`, { status: 'removed' }, 'PATCH')).status).toBe(200);
  expect(await asta.board()).toMatchObject({ listed: true, rows: ['1 Anton Example 25'] });

  // Re-invite Alma and accept the invitation from the outbox.
  await env.DIRECTORY.exec('DELETE FROM outbox');
  expect(
    (
      await asta.send('/invitations', {
        people: [{ email: 'alpha.member1@nucleate.test', role: 'member' }],
      })
    ).status,
  ).toBe(201);
  const inviteRow = await env.DIRECTORY.prepare(
    'SELECT link FROM outbox WHERE "to" = ? ORDER BY created_at DESC LIMIT 1',
  )
    .bind('alpha.member1@nucleate.test')
    .first<{ link: string }>();
  expect(inviteRow?.link).toBeTruthy();
  const token = new URL(inviteRow?.link ?? '', origin).hash.slice(1);
  expect(
    (
      await ask('/api/invitation', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
    ).status,
  ).toBe(200);

  // Re-signed-in Alma is back in Alpha under the same row, but stays OFF Rank until she opts in!
  const almaReturned = await signedIn('alpha.member1');
  const returnedRank = await almaReturned.rank();
  expect(returnedRank.choice).toBe(false);
  expect(returnedRank.listed).toBe(false);
  expect(await asta.board()).toMatchObject({ listed: true, rows: ['1 Anton Example 25'] });

  // Once Alma explicitly opts back in, she appears on Rank again.
  expect((await almaReturned.choose(true)).status).toBe(200);
  expect(await asta.board()).toMatchObject({
    listed: true,
    rows: ['1 Alma Example 35', '2 Anton Example 25'],
  });
});

it('keeps a pre-0060 removed member (null rank_choices) off Rank when re-invited into an opt-out chapter (Epic 8 M1)', async () => {
  const asta = await signedIn('alpha.lead');
  expect((await asta.give(agnes, 40)).status).toBe(200);
  expect((await asta.send(`/people/${agnes}`, { status: 'removed' }, 'PATCH')).status).toBe(200);

  // Simulate pre-0060 state where removing a member deleted their rank_choices row (null).
  await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage }) => {
    storage.sql.exec('DELETE FROM rank_choices WHERE member_id = ?', agnes);
  });

  // Re-invite Agnes into the opt-out chapter and accept the invitation.
  await env.DIRECTORY.exec('DELETE FROM outbox');
  expect(
    (
      await asta.send('/invitations', {
        people: [{ email: 'alpha.member3@nucleate.test', role: 'member' }],
      })
    ).status,
  ).toBe(201);
  const inviteRow = await env.DIRECTORY.prepare(
    'SELECT link FROM outbox WHERE "to" = ? ORDER BY created_at DESC LIMIT 1',
  )
    .bind('alpha.member3@nucleate.test')
    .first<{ link: string }>();
  const token = new URL(inviteRow?.link ?? '', origin).hash.slice(1);
  expect(
    (
      await ask('/api/invitation', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
    ).status,
  ).toBe(200);

  // Even though rank_choices was null before join(), join() persisted taking_part = false!
  const agnesReturned = await signedIn('alpha.member3');
  const returnedRank = await agnesReturned.rank();
  expect(returnedRank.choice).toBe(false);
  expect(returnedRank.listed).toBe(false);
  expect(await asta.board()).toMatchObject({ listed: true, rows: ['1 Anton Example 25'] });
});
