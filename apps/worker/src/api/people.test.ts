import { peopleSchema, personSchema, sessionSchema, teamsSchema } from '@nucleate/shared';
import { env } from 'cloudflare:workers';
import { runInDurableObject } from 'cloudflare:test';
import { beforeEach, expect, it } from 'vitest';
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

/** A demo person's id in their chapter's store, as the demo data gives it. */
const idOf = (person: string) => `member-demo-${person}`;

/** A browser signed in as a demo person, and what it asks of a chapter's people. */
async function signedIn(person: string, chapter = person.split('.')[0]) {
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST' });
  const headers = { Cookie: cookieOf(door) };
  const at = `/api/c/${chapter}`;
  return {
    headers,
    people: () => ask(`${at}/people`, { headers }),
    person: (id: string) => ask(`${at}/people/${id}`, { headers }),
    change: (id: string, body: unknown) =>
      ask(`${at}/people/${id}`, { method: 'PATCH', headers, body: JSON.stringify(body) }),
    /** The status of each route of the chapter that a member reads. */
    opens: async () =>
      Promise.all(
        ['/me', '/people', `/people/${idOf('alpha.lead')}`, '/contents'].map(
          async (route) => (await ask(`${at}${route}`, { headers })).status,
        ),
      ),
    chapters: async () =>
      sessionSchema.parse(await (await ask('/api/session', { headers })).json()).chapters,
  };
}

const namesIn = async (answer: Response) =>
  peopleSchema
    .parse(await answer.json())
    .people.map(({ name, role, status }) => [name, role, status]);

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM sessions');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

it('lists the chapter’s people by name for any member, as they show themselves and nothing more', async () => {
  const alma = await signedIn('alpha.member1');
  const listed = await alma.people();
  expect(listed.status).toBe(200);
  expect(await namesIn(listed.clone())).toEqual([
    ['Agnes Example', 'member', undefined],
    ['Aksel Example', 'coordinator', undefined],
    ['Alma Example', 'member', undefined],
    ['Anton Example', 'member', undefined],
    ['Asta Example', 'lead', undefined],
  ]);
  // As it arrives, not as a schema reads it: no email, no user id, no time zone, no choices, and,
  // to a member who is no lead, nothing of where a membership stands (answer A22).
  const [first] = (await listed.json<{ people: object[] }>()).people;
  expect(Object.keys(first ?? {}).sort()).toEqual(
    ['id', 'line', 'name', 'photo', 'role', 'skills', 'wants', 'work'].sort(),
  );

  // An email is in the list only where its owner chose to show it.
  await ask('/api/c/alpha/me', {
    method: 'PUT',
    headers: alma.headers,
    body: JSON.stringify({
      name: 'Alma Example',
      line: '',
      work: '',
      skills: ['Writing'],
      wants: [],
      timeZone: null,
      showEmail: true,
    }),
  });
  const after = peopleSchema.parse(await (await alma.people()).json()).people;
  expect(after.filter(({ email }) => email)).toMatchObject([
    { name: 'Alma Example', email: 'alpha.member1@nucleate.test', skills: ['Writing'] },
  ]);

  // Nobody outside the chapter: signed out 401, another chapter’s lead 404.
  expect((await ask('/api/c/alpha/people')).status).toBe(401);
  expect((await (await signedIn('beta.lead', 'alpha')).people()).status).toBe(404);
});

it('lets a lead change a member, and nobody else: 403 for a member and a coordinator, 404 elsewhere', async () => {
  const anton = idOf('alpha.member2');
  for (const person of ['alpha.member1', 'alpha.coordinator']) {
    const somebody = await signedIn(person);
    for (const change of [{ role: 'lead' }, { status: 'paused' }, { status: 'removed' }]) {
      expect(
        (await somebody.change(anton, change)).status,
        `${person} ${JSON.stringify(change)}`,
      ).toBe(403);
    }
  }
  const bodil = await signedIn('beta.lead', 'alpha');
  expect((await bodil.change(anton, { status: 'removed' })).status).toBe(404);
  // Beta's lead with an Alpha id at Beta's own address finds nobody there.
  expect((await (await signedIn('beta.lead')).change(anton, { status: 'removed' })).status).toBe(
    404,
  );

  const asta = await signedIn('alpha.lead');
  for (const unusable of [{}, { role: 'owner' }, { role: 'lead', status: 'active' }, 'removed']) {
    expect((await asta.change(anton, unusable)).status, JSON.stringify(unusable)).toBe(400);
  }
  expect((await asta.change('nobody', { role: 'lead' })).status).toBe(404);
  expect(await namesIn(await asta.people())).toContainEqual(['Anton Example', 'member', 'active']);

  const made = await asta.change(anton, { role: 'coordinator' });
  expect(made.status).toBe(200);
  expect(personSchema.parse(await made.json())).toMatchObject({
    name: 'Anton Example',
    role: 'coordinator',
  });
  expect(await namesIn(await asta.people())).toContainEqual([
    'Anton Example',
    'coordinator',
    'active',
  ]);
});

it('refuses a paused member at every route of the chapter from their next request, and lets them back when resumed', async () => {
  const [asta, anton] = [await signedIn('alpha.lead'), await signedIn('alpha.member2')];
  expect(await anton.opens()).toEqual([200, 200, 200, 200]);

  expect((await asta.change(idOf('alpha.member2'), { status: 'paused' })).status).toBe(200);
  expect(await anton.opens()).toEqual([404, 404, 404, 404]);
  expect(await anton.chapters()).toEqual([]);
  // Still among the people, marked paused.
  expect(await namesIn(await asta.people())).toContainEqual(['Anton Example', 'member', 'paused']);

  expect((await asta.change(idOf('alpha.member2'), { status: 'active' })).status).toBe(200);
  expect(await anton.opens()).toEqual([200, 200, 200, 200]);
  expect(await anton.chapters()).toMatchObject([{ slug: 'alpha' }]);
});

it('tells leads alone that somebody is paused: to every other member a paused member is nobody', async () => {
  const [asta, alma] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  const anton = idOf('alpha.member2');
  expect((await asta.change(anton, { status: 'paused' })).status).toBe(200);

  expect(await namesIn(await asta.people())).toContainEqual(['Anton Example', 'member', 'paused']);
  expect((await asta.person(anton)).status).toBe(200);

  for (const person of ['alpha.member1', 'alpha.coordinator']) {
    const somebody = await signedIn(person);
    const listed = await somebody.people();
    const raw = await listed.text();
    expect(raw, person).not.toContain('Anton Example');
    expect(raw, person).not.toContain('"status"');
    expect((await somebody.person(anton)).status, person).toBe(404);
  }
  expect((await alma.person(idOf('alpha.member3'))).status).toBe(200);
});

it('serves a paused member’s photo to nobody, until a lead resumes them', async () => {
  const [asta, alma, anton] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
  ];
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 7, 7, 7]);
  const sent = await ask('/api/c/alpha/me/photo', {
    method: 'PUT',
    headers: { ...anton.headers, 'Content-Type': 'image/jpeg' },
    body: jpeg,
  });
  const { photo } = await sent.json<{ photo: string }>();
  const photoAt = (person: { headers: Record<string, string> }) =>
    ask(`/api/c/alpha/photos/${photo}`, { headers: person.headers });
  expect((await photoAt(alma)).status).toBe(200);

  expect((await asta.change(idOf('alpha.member2'), { status: 'paused' })).status).toBe(200);
  expect([(await photoAt(alma)).status, (await photoAt(asta)).status]).toEqual([404, 404]);

  // A lead's list names no photo for him while he is paused: there is none to ask for.
  const antonIn = async () =>
    peopleSchema
      .parse(await (await asta.people()).json())
      .people.find(({ id }) => id === idOf('alpha.member2'));
  expect((await asta.change(idOf('alpha.member2'), { status: 'paused' })).status).toBe(200);
  expect(await antonIn()).toMatchObject({ status: 'paused', photo: null });

  expect((await asta.change(idOf('alpha.member2'), { status: 'active' })).status).toBe(200);
  expect((await photoAt(alma)).status).toBe(200);
  expect(await antonIn()).toMatchObject({ status: 'active', photo });
});

it('refuses a removed member everywhere in the chapter, and keeps their name and nothing else', async () => {
  const [asta, anton] = [await signedIn('alpha.lead'), await signedIn('alpha.member2')];
  const id = idOf('alpha.member2');
  await ask('/api/c/alpha/me', {
    method: 'PUT',
    headers: anton.headers,
    body: JSON.stringify({
      name: 'Anton Example',
      line: 'Events.',
      work: 'Physics',
      skills: ['Design'],
      wants: [],
      timeZone: null,
      showEmail: true,
    }),
  });

  expect((await asta.change(id, { status: 'removed' })).status).toBe(200);
  expect(await anton.opens()).toEqual([404, 404, 404, 404]);
  expect(await anton.chapters()).toEqual([]);
  expect((await namesIn(await asta.people())).map(([name]) => name)).not.toContain('Anton Example');

  // Found by his id, for what he did here: his name, and nothing else he said.
  const kept = await asta.person(id);
  expect(await kept.json()).toEqual({
    id,
    name: 'Anton Example',
    role: 'member',
    status: 'removed',
    photo: null,
    line: '',
    work: '',
    skills: [],
    wants: [],
  });
  // Nothing more can be done to somebody who has gone.
  expect((await asta.change(id, { status: 'active' })).status).toBe(404);
  expect((await asta.change(id, { role: 'lead' })).status).toBe(404);
});

it('never leaves a chapter without a lead, also when two leads change at the same moment', async () => {
  const asta = await signedIn('alpha.lead');
  const self = idOf('alpha.lead');
  for (const change of [
    { role: 'member' },
    { role: 'coordinator' },
    { status: 'paused' },
    { status: 'removed' },
  ]) {
    const refused = await asta.change(self, change);
    expect(refused.status, JSON.stringify(change)).toBe(409);
    expect(await refused.json()).toEqual({ refused: 'lastLead' });
  }
  expect(await asta.opens()).toEqual([200, 200, 200, 200]);

  // With Aksel a lead too: each steps down at the same moment. One may; the other is the last lead.
  expect((await asta.change(idOf('alpha.coordinator'), { role: 'lead' })).status).toBe(200);
  const aksel = await signedIn('alpha.coordinator');
  const both = await Promise.all([
    asta.change(self, { role: 'coordinator' }),
    aksel.change(idOf('alpha.coordinator'), { role: 'coordinator' }),
  ]);
  expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);
  const leads = (await namesIn(await asta.people())).filter(([, role]) => role === 'lead');
  expect(leads).toHaveLength(1);

  // Both leads again, and each makes the other a member at the same moment: of the two, the
  // second is no longer a lead when its turn comes.
  const astaLeads = leads[0]?.[0] === 'Asta Example';
  const again = await (astaLeads ? asta : aksel).change(
    astaLeads ? idOf('alpha.coordinator') : self,
    {
      role: 'lead',
    },
  );
  expect(again.status).toBe(200);
  const crossed = await Promise.all([
    asta.change(idOf('alpha.coordinator'), { role: 'member' }),
    aksel.change(self, { role: 'member' }),
  ]);
  expect(crossed.map(({ status }) => status).sort()).toEqual([200, 403]);
  expect((await namesIn(await asta.people())).filter(([, role]) => role === 'lead')).toHaveLength(
    1,
  );
});

it('counts only a lead who can open the chapter: beside a paused lead, the active one is the last', async () => {
  const asta = await signedIn('alpha.lead');
  const [self, aksel] = [idOf('alpha.lead'), idOf('alpha.coordinator')];
  expect((await asta.change(aksel, { role: 'lead' })).status).toBe(200);
  expect((await asta.change(aksel, { status: 'paused' })).status).toBe(200);
  for (const change of [
    { role: 'member' },
    { role: 'coordinator' },
    { status: 'paused' },
    { status: 'removed' },
  ]) {
    expect((await asta.change(self, change)).status, JSON.stringify(change)).toBe(409);
  }
  expect(await namesIn(await asta.people())).toContainEqual(['Asta Example', 'lead', 'active']);
});

/** Alpha's teams as a member sees them: each team's members and coordinator, and who asks to join. */
async function teamsSeenBy(person: { headers: Record<string, string> }) {
  const answer = await ask('/api/c/alpha/teams', { headers: person.headers });
  return teamsSchema.parse(await answer.json());
}

it('takes a removed member off every team, ends their requests, and a team they coordinated has no coordinator', async () => {
  const [asta, agnes] = [await signedIn('alpha.lead'), await signedIn('alpha.member3')];
  // Agnes coordinates Partnerships, and asks to join Events.
  expect(
    (
      await ask('/api/c/alpha/teams/demo-alpha-team-1/requests', {
        method: 'POST',
        headers: agnes.headers,
      })
    ).status,
  ).toBe(200);

  expect((await asta.change(idOf('alpha.member3'), { status: 'removed' })).status).toBe(200);

  // The rows themselves: the teams' own reading already leaves a removed member out.
  const rows = await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, state) => {
    const of = (table: string) =>
      state.storage.sql
        .exec(`SELECT count(*) AS n FROM ${table} WHERE member_id = ?`, idOf('alpha.member3'))
        .one().n;
    const coordinating = state.storage.sql
      .exec('SELECT count(*) AS n FROM teams WHERE coordinator_id = ?', idOf('alpha.member3'))
      .one().n;
    return [of('team_members'), of('join_requests'), coordinating];
  });
  expect(rows).toEqual([0, 0, 0]);
  const partnerships = (await teamsSeenBy(asta)).teams.find(({ name }) => name === 'Partnerships');
  expect(partnerships).toMatchObject({ coordinator: null });
});

it('shows a paused member, and a paused team coordinator, on no team until a lead resumes them', async () => {
  const [asta, alma] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  const events = async () => {
    const { teams, people } = await teamsSeenBy(alma);
    const team = teams.find(({ name }) => name === 'Events');
    return {
      members: team?.members,
      coordinator: team?.coordinator,
      people: people.map(({ id }) => id),
    };
  };
  const [anton, aksel] = [idOf('alpha.member2'), idOf('alpha.coordinator')];
  expect(await events()).toMatchObject({
    members: [aksel, anton, idOf('alpha.lead')],
    coordinator: aksel,
  });

  for (const paused of [anton, aksel]) {
    expect((await asta.change(paused, { status: 'paused' })).status).toBe(200);
  }
  const whilePaused = await events();
  expect(whilePaused).toMatchObject({ members: [idOf('alpha.lead')], coordinator: null });
  expect(whilePaused.people).not.toContain(anton);

  for (const resumed of [anton, aksel]) {
    expect((await asta.change(resumed, { status: 'active' })).status).toBe(200);
  }
  expect(await events()).toMatchObject({
    members: [aksel, anton, idOf('alpha.lead')],
    coordinator: aksel,
  });
});

it('takes a change from a page of the app only', async () => {
  const asta = await signedIn('alpha.lead');
  const elsewhere = await worker.fetch(
    new Request(`${origin}/api/c/alpha/people/${idOf('alpha.member2')}`, {
      method: 'PATCH',
      headers: asta.headers,
      body: JSON.stringify({ status: 'removed' }),
    }),
    env,
  );
  expect(elsewhere.status).toBe(403);
  expect(await namesIn(await asta.people())).toContainEqual(['Anton Example', 'member', 'active']);
});

it('checks the expected member before selecting a directory or its teams', async () => {
  const member = await signedIn('alpha.member1');
  for (const endpoint of ['people', 'teams']) {
    const read = (expected: string) =>
      ask('/api/c/alpha/' + endpoint, {
        headers: { ...member.headers, 'X-Expected-Member': expected },
      });
    expect((await read(idOf('alpha.member1'))).status).toBe(200);
    expect((await read('previous-member')).status).toBe(412);
  }
});

it('binds directory changes to the member who opened the form', async () => {
  const lead = await signedIn('alpha.lead');
  for (const [path, method, data] of [
    ['teams', 'POST', { name: 'Workshop', purpose: 'Plans the next workshop.' }],
    ['people/' + idOf('alpha.member1'), 'PATCH', { role: 'coordinator' }],
  ] as const) {
    const save = (actor: string) =>
      ask('/api/c/alpha/' + path, {
        method,
        headers: { ...lead.headers, 'X-Expected-Member': actor },
        body: JSON.stringify(data),
      });
    expect((await save('previous-member')).status).toBe(412);
    expect((await save(idOf('alpha.lead'))).status).toBe(200);
  }
});
