import { teamsSchema, type Teams } from '@nucleate/shared';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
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

// The demo data's ids, which every reset gives again: Alpha's Events, coordinated by Aksel, the
// chapter's coordinator, with Anton and Asta; and Partnerships, coordinated by Agnes, a member,
// with Asta.
const [events, partnerships] = ['demo-alpha-team-1', 'demo-alpha-team-2'];
const id = (person: string) => `member-demo-${person}`;

/** A browser signed in through the demo door, and what it asks of the teams of a chapter. */
async function signedIn(person: string, chapter = person.split('.')[0]) {
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST' });
  const headers = { Cookie: cookieOf(door) };
  const at = `/api/c/${chapter}/teams`;
  const send = (path: string, method: string, body?: unknown) =>
    ask(at + path, { method, headers, ...(body !== undefined && { body: JSON.stringify(body) }) });
  return {
    headers,
    teams: async () => teamsSchema.parse(await (await ask(at, { headers })).json()),
    start: (name: string, purpose = 'For what it does.') => send('', 'POST', { name, purpose }),
    add: (team: string, ...members: string[]) => send(`/${team}/members`, 'POST', { members }),
    remove: (team: string, member: string) => send(`/${team}/members/${member}`, 'DELETE'),
    coordinate: (team: string, member: string) => send(`/${team}/coordinator`, 'PUT', { member }),
    askToJoin: (team: string) => send(`/${team}/requests`, 'POST'),
    answer: (team: string, member: string, accept: boolean) =>
      send(`/${team}/requests/${member}`, 'POST', { accept }),
  };
}
const teamIn = async (answer: Response | Teams, team: string) => {
  const teams = answer instanceof Response ? teamsSchema.parse(await answer.json()) : answer;
  return teams.teams.find(({ id: one }) => one === team);
};

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM sessions');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('shows every member the teams, their team coordinator and their members, by name and photo only', async () => {
  const alma = await signedIn('alpha.member1');
  const answer = await ask('/api/c/alpha/teams', { headers: alma.headers });
  const raw = await answer.text();
  expect(raw).not.toContain('@');
  expect(raw).not.toMatch(/"(email|line|skills|role|userId)"/);
  const { people, teams } = teamsSchema.parse(JSON.parse(raw));
  expect(teams).toEqual([
    {
      id: events,
      name: 'Events',
      purpose: 'Plans the chapter’s meetups, talks and socials.',
      coordinator: id('alpha.coordinator'),
      // By name: Aksel, Anton, Asta.
      members: [id('alpha.coordinator'), id('alpha.member2'), id('alpha.lead')],
      request: null,
    },
    expect.objectContaining({ name: 'Partnerships', coordinator: id('alpha.member3') }),
  ]);
  // The people the teams name, and herself: nobody else of the chapter.
  expect(people.map(({ name }) => name)).toEqual([
    'Agnes Example',
    'Aksel Example',
    'Alma Example',
    'Anton Example',
    'Asta Example',
  ]);
  expect(people[0]).toEqual({ id: id('alpha.member3'), name: 'Agnes Example', photo: null });
});

it('returns the verified team management permission for the viewer', async () => {
  for (const [person, mayManage] of [
    ['alpha.lead', true],
    ['alpha.member1', false],
  ] as const) {
    const { headers } = await signedIn(person);
    const reply = await ask('/api/c/alpha/teams', { headers });
    expect(await reply.json()).toMatchObject({ mayManage });
  }
});

it('lets a lead create a team, and refuses a name of another team, spaces alone, and too long', async () => {
  const asta = await signedIn('alpha.lead');
  const made = await asta.start('  Out   reach ', ' Brings new members in. ');
  expect(made.status).toBe(200);
  const outreach = teamsSchema
    .parse(await made.json())
    .teams.find(({ name }) => name === 'Out reach');
  expect(outreach).toMatchObject({
    purpose: 'Brings new members in.',
    members: [],
    coordinator: null,
  });

  for (const taken of ['out reach', 'EVENTS', ' Events ']) {
    const refused = await asta.start(taken);
    expect([refused.status, await refused.json()], taken).toEqual([409, { refused: 'taken' }]);
  }
  for (const body of [
    { name: '   ', purpose: 'For it.' },
    { name: 'Fine', purpose: ' \n ' },
    { name: 'a'.repeat(41), purpose: 'For it.' },
    { name: 'Fine', purpose: 'a'.repeat(141) },
    { name: 'Fine' },
  ]) {
    const refused = await ask('/api/c/alpha/teams', {
      method: 'POST',
      headers: asta.headers,
      body: JSON.stringify(body),
    });
    expect(refused.status, JSON.stringify(body)).toBe(400);
  }
  expect((await asta.start('a'.repeat(40), 'b'.repeat(140))).status).toBe(200);
  expect((await asta.teams()).teams).toHaveLength(4);
});

it('lets only a lead create a team, add or remove members and name a team coordinator', async () => {
  for (const person of ['alpha.member1', 'alpha.coordinator', 'alpha.member3']) {
    const them = await signedIn(person);
    const refused = [
      await them.start('Theirs'),
      await them.add(events, id('alpha.member1')),
      await them.remove(events, id('alpha.member2')),
      await them.coordinate(events, id('alpha.member2')),
    ];
    expect(
      refused.map(({ status }) => status),
      person,
    ).toEqual([403, 403, 403, 403]);
  }
  const asta = await signedIn('alpha.lead');
  expect(await teamIn(await asta.teams(), events)).toMatchObject({
    coordinator: id('alpha.coordinator'),
    members: [id('alpha.coordinator'), id('alpha.member2'), id('alpha.lead')],
  });
});

it('adds members of this chapter only, once each, and refuses anybody else before writing anything', async () => {
  const asta = await signedIn('alpha.lead');
  // Beta's member, by the id Beta's store knows them by, by their user id, and nobody.
  for (const stranger of [id('beta.member1'), 'demo-beta.member1', 'nobody']) {
    const refused = await asta.add(partnerships, id('alpha.member1'), stranger);
    expect([refused.status, await refused.json()], stranger).toEqual([
      409,
      { refused: 'notMember' },
    ]);
  }
  expect((await teamIn(await asta.teams(), partnerships))?.members).toHaveLength(2);
  const added = await asta.add(partnerships, id('alpha.member1'), id('alpha.member2'));
  expect((await teamIn(added, partnerships))?.members).toEqual([
    id('alpha.member3'),
    id('alpha.member1'),
    id('alpha.member2'),
    id('alpha.lead'),
  ]);
  // Twice is once.
  expect(
    (await teamIn(await asta.add(partnerships, id('alpha.member1')), partnerships))?.members,
  ).toHaveLength(4);
  expect((await asta.add('no-such-team', id('alpha.member1'))).status).toBe(404);
});

it('names a team coordinator among the team’s members, and a team coordinator who leaves coordinates no more', async () => {
  const asta = await signedIn('alpha.lead');
  const notOnIt = await asta.coordinate(events, id('alpha.member1'));
  expect([notOnIt.status, await notOnIt.json()]).toEqual([409, { refused: 'notOnTeam' }]);
  expect(
    (await teamIn(await asta.coordinate(events, id('alpha.member2')), events))?.coordinator,
  ).toBe(id('alpha.member2'));
  const anton = await signedIn('alpha.member2');
  const left = await anton.remove(events, id('alpha.member2'));
  expect(await teamIn(left, events)).toMatchObject({
    coordinator: null,
    members: [id('alpha.coordinator'), id('alpha.lead')],
  });
  // Leaving twice changes nothing; a member removes nobody else.
  expect((await anton.remove(events, id('alpha.member2'))).status).toBe(200);
  expect((await anton.remove(events, id('alpha.lead'))).status).toBe(403);
});

it('takes a request to join once for each team, and tells the asker where it stands', async () => {
  const alma = await signedIn('alpha.member1');
  const [first, second] = [await alma.askToJoin(events), await alma.askToJoin(events)];
  expect([first.status, second.status]).toEqual([200, 200]);
  const asked = await teamIn(second, events);
  expect(asked).toMatchObject({ request: 'asked' });
  // Nobody but those who may answer is told who asks.
  expect(asked?.asking).toBeUndefined();
  const aksel = await signedIn('alpha.coordinator');
  expect((await teamIn(await aksel.teams(), events))?.asking).toEqual([id('alpha.member1')]);
  // Somebody on the team has nothing to ask.
  const anton = await signedIn('alpha.member2');
  expect(await teamIn(await anton.askToJoin(events), events)).toMatchObject({ request: null });
  expect((await teamIn(await aksel.teams(), events))?.asking).toEqual([id('alpha.member1')]);
  expect((await alma.askToJoin('no-such-team')).status).toBe(404);
});

it('lets a lead or that team’s coordinator answer, and nobody else: not the chapter’s coordinator, nor another team’s', async () => {
  const [alma, anton] = [await signedIn('alpha.member1'), await signedIn('alpha.member2')];
  await alma.askToJoin(partnerships);
  await anton.askToJoin(partnerships);
  // Aksel coordinates the chapter and Events, not Partnerships.
  const aksel = await signedIn('alpha.coordinator');
  expect((await aksel.answer(partnerships, id('alpha.member1'), true)).status).toBe(403);
  expect((await teamIn(await aksel.teams(), partnerships))?.asking).toBeUndefined();
  const asked = await (
    await signedIn('alpha.member1')
  ).answer(partnerships, id('alpha.member2'), true);
  expect(asked.status).toBe(403);

  const agnes = await signedIn('alpha.member3');
  const accepted = await agnes.answer(partnerships, id('alpha.member1'), true);
  expect(await teamIn(accepted, partnerships)).toMatchObject({
    members: [id('alpha.member3'), id('alpha.member1'), id('alpha.lead')],
    asking: [id('alpha.member2')],
  });
  const asta = await signedIn('alpha.lead');
  const declined = await asta.answer(partnerships, id('alpha.member2'), false);
  expect((await teamIn(declined, partnerships))?.asking).toEqual([]);
  expect(await teamIn(await anton.teams(), partnerships)).toMatchObject({ request: 'declined' });
  // A request that was answered is not answered again, by the same or by another.
  for (const again of [
    await agnes.answer(partnerships, id('alpha.member1'), false),
    await agnes.answer(partnerships, id('alpha.member2'), true),
  ]) {
    expect([again.status, await again.json()]).toEqual([409, { refused: 'answered' }]);
  }
  // After a decline the member may ask again, and is answered anew.
  expect(await teamIn(await anton.askToJoin(partnerships), partnerships)).toMatchObject({
    request: 'asked',
  });
  expect(
    (await teamIn(await agnes.answer(partnerships, id('alpha.member2'), true), partnerships))
      ?.members,
  ).toContain(id('alpha.member2'));
});

it('answers a request once when two answer it at the same moment', async () => {
  await (await signedIn('alpha.member1')).askToJoin(partnerships);
  const [asta, agnes] = [await signedIn('alpha.lead'), await signedIn('alpha.member3')];
  const both = await Promise.all([
    asta.answer(partnerships, id('alpha.member1'), false),
    agnes.answer(partnerships, id('alpha.member1'), true),
  ]);
  expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
});

it('keeps another chapter’s teams to itself: the same 404 as a chapter that does not exist, and no store reached', async () => {
  const asta = await signedIn('alpha.lead', 'beta');
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  const beta = ['demo-beta-team-1', id('beta.member1')] as const;
  const asked = [
    await ask('/api/c/beta/teams', { headers: asta.headers }),
    await asta.start('Ours'),
    await asta.add(beta[0], beta[1]),
    await asta.askToJoin(beta[0]),
    await asta.answer(beta[0], beta[1], true),
  ];
  expect(asked.map(({ status }) => status)).toEqual([404, 404, 404, 404, 404]);
  expect(reached).not.toHaveBeenCalled();
  expect((await ask('/api/c/alpha/teams')).status).toBe(401);
});

it('creates one team of a name when a lead presses twice at once', async () => {
  const asta = await signedIn('alpha.lead');
  const both = await Promise.all([asta.start('Outreach'), asta.start('Outreach')]);
  expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
  expect((await asta.teams()).teams.map(({ name }) => name)).toEqual([
    'Events',
    'Outreach',
    'Partnerships',
  ]);
});

it('shows nobody who has not said their name, and lets them be added to no team, nor ask', async () => {
  const chapter = env.CHAPTER.getByName(crypto.randomUUID());
  const now = new Date('2026-11-23T12:00:00Z');
  const person = (key: string, name: string, role: 'lead' | 'member' = 'member') => ({
    id: key,
    userId: `user-${key}`,
    name,
    role,
    createdAt: now,
  });
  await chapter.loadDemo([person('lead', 'Gamma Lead', 'lead'), person('new', '')], now);
  const made = await chapter.changeTeams(
    'user-lead',
    { kind: 'start', team: { name: 'Web', purpose: 'Pages.' } },
    now,
  );
  const team = made && 'teams' in made ? (made.teams[0]?.id ?? '') : '';
  expect((await chapter.teamsFor('user-lead'))?.people.map(({ id: one }) => one)).toEqual(['lead']);
  expect(
    await chapter.changeTeams('user-lead', { kind: 'add', team, members: ['new'] }, now),
  ).toEqual({
    refused: 'notMember',
  });
  expect(await chapter.changeTeams('user-new', { kind: 'ask', team }, now)).toEqual({
    refused: 'notMember',
  });
  // And somebody who is no member here asks nothing of it.
  expect(await chapter.teamsFor('user-nobody')).toBeUndefined();
  expect(await chapter.changeTeams('user-nobody', { kind: 'ask', team }, now)).toBeUndefined();
});

it('loads the demo teams again with every reset, and nothing a lead added to them', async () => {
  const asta = await signedIn('alpha.lead');
  await asta.start('Outreach');
  await asta.add(events, id('alpha.member1'));
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
  const { teams } = await asta.teams();
  expect(teams.map(({ name }) => name)).toEqual(['Events', 'Partnerships']);
  expect((await teamIn({ people: [], teams }, events))?.members).not.toContain(id('alpha.member1'));
});

it('answers a member’s request when a lead adds her: she no longer asks, and nobody is told she does', async () => {
  const alma = await signedIn('alpha.member1');
  await alma.askToJoin(partnerships);
  const asta = await signedIn('alpha.lead');
  const added = await teamIn(await asta.add(partnerships, id('alpha.member1')), partnerships);
  expect(added?.members).toContain(id('alpha.member1'));
  expect(added?.asking).toEqual([]);
  expect(await teamIn(await alma.teams(), partnerships)).toMatchObject({ request: null });
  const agnes = await signedIn('alpha.member3');
  expect((await teamIn(await agnes.teams(), partnerships))?.asking).toEqual([]);
});

it('names each asker among the people for a team coordinator who is no lead, and only the askers she may answer', async () => {
  await (await signedIn('alpha.member1')).askToJoin(partnerships);
  await (await signedIn('alpha.member2')).askToJoin(partnerships);
  const { people, teams } = await (await signedIn('alpha.member3')).teams();
  expect(teams.find(({ id: one }) => one === partnerships)?.asking).toEqual([
    id('alpha.member1'),
    id('alpha.member2'),
  ]);
  expect(people.map(({ id: one }) => one)).toEqual(
    expect.arrayContaining([id('alpha.member1'), id('alpha.member2')]),
  );
  expect(teams.find(({ id: one }) => one === events)?.asking).toBeUndefined();
});

it('refuses a team or a member named in the address in a form no id has, before any store is asked', async () => {
  const asta = await signedIn('alpha.lead');
  const reached = vi.spyOn(env.CHAPTER, 'getByName');
  const long = 'x'.repeat(65);
  const asked = [
    await asta.add(long, id('alpha.member1')),
    await asta.remove(long, id('alpha.member1')),
    await asta.remove(events, long),
    await asta.coordinate(long, id('alpha.member2')),
    await asta.askToJoin(long),
    await asta.answer(events, long, true),
  ];
  expect(asked.map(({ status }) => status)).toEqual([400, 400, 400, 400, 400, 400]);
  expect(reached).not.toHaveBeenCalled();
});
