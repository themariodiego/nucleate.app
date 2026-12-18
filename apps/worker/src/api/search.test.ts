import { env } from 'cloudflare:workers';
import { outboxSchema } from '@nucleate/shared';
import { searchLimits, searchResultsSchema } from '@nucleate/shared/search';
import { beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const nowIso = '2037-04-02T12:00:00Z';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const memberIdOf = (chapter: string, person: string) => `member-demo-${chapter}.${person}`;

async function signedIn(person: string) {
  const [chapter = 'alpha'] = person.split('.');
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
  const send = (path: string, body?: unknown, method = 'POST', extra?: Record<string, string>) =>
    ask(`/api/c/${chapter}${path}`, {
      method,
      headers: { ...headers, ...extra },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  const search = async (q?: string, extra?: Record<string, string>, targetChapter = chapter) => {
    const query = q === undefined ? '' : `?q=${encodeURIComponent(q)}`;
    const res = await ask(`/api/c/${targetChapter}/search${query}`, {
      headers: { ...headers, ...extra },
    });
    return {
      status: res.status,
      data: res.ok ? searchResultsSchema.parse(await res.json()) : undefined,
      raw: res.ok ? undefined : await res.text(),
    };
  };
  return { headers, send, search };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  vi.spyOn(clock, 'now').mockReturnValue(new Date(nowIso));
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

it('rejects unauthenticated, cross-chapter, stale-member and overly long queries, and handles empty queries cleanly', async () => {
  const unauthed = await ask('/api/c/alpha/search?q=welcome');
  expect(unauthed.status).toBe(401);

  const member = await signedIn('alpha.member1');

  // Cross-chapter access returns 404.
  expect((await member.search('welcome', undefined, 'beta')).status).toBe(404);

  // X-Expected-Member mismatch returns 412.
  expect(
    (await member.search('welcome', { 'X-Expected-Member': memberIdOf('alpha', 'lead') })).status,
  ).toBe(412);

  // Overly long query returns 400.
  expect((await member.search('a'.repeat(searchLimits.maxQuery + 1))).status).toBe(400);

  // Omitted or blank query returns 200 with empty groups and verified memberId.
  for (const q of [undefined, '', '   ']) {
    const res = await member.search(q, { 'X-Expected-Member': memberIdOf('alpha', 'member1') });
    expect(res.status).toBe(200);
    expect(res.data).toMatchObject({
      memberId: memberIdOf('alpha', 'member1'),
      tasks: [],
      playbooks: [],
      events: [],
      people: [],
      more: { tasks: false, playbooks: false, events: false, people: false },
    });
  }
});

it('groups matching tasks, playbooks, events and people, folds accents, and ranks primary matches first', async () => {
  const [lead, member] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1')]);

  // Give member1 an accented name and distinctive skill.
  expect(
    (
      await member.send(
        '/me',
        {
          name: 'Søren Solstice',
          line: 'Runs chapter solstice briefings.',
          work: 'Genomics',
          skills: ['Åse mentoring', 'Solstice hosting'],
          wants: ['Fundraising'],
          timeZone: 'Europe/Copenhagen',
          showEmail: false,
        },
        'PUT',
      )
    ).status,
  ).toBe(200);

  // Seed a published task, playbook, and event matching "solstice".
  expect(
    (
      await lead.send('/tasks', {
        title: 'Solstice room setup',
        why: 'Need chairs ready.',
        done: 'Chairs arranged.',
        teamId: 'demo-alpha-team-1',
        size: 'small',
        due: null,
        playbookId: null,
        state: 'open',
      })
    ).status,
  ).toBe(201);
  expect(
    (
      await lead.send('/tasks', {
        title: 'Prepare chairs',
        why: 'For the solstice showcase.',
        done: 'Done.',
        teamId: null,
        size: 'small',
        due: null,
        playbookId: null,
        state: 'open',
      })
    ).status,
  ).toBe(201);

  expect(
    (
      await lead.send('/playbooks', {
        id: crypto.randomUUID(),
        content: {
          title: 'Solstice guide',
          category: 'Events',
          purpose: 'Run the annual solstice gathering.',
          body: '## Setup\nOpen the doors early.',
        },
      })
    ).status,
  ).toBe(200);

  const draftUuid = crypto.randomUUID();
  expect(
    (
      await lead.send('/event-drafts', {
        expectedMember: memberIdOf('alpha', 'lead'),
        id: draftUuid,
        title: 'Solstice gathering',
      })
    ).status,
  ).toBe(204);
  expect(
    (
      await lead.send(
        `/event-drafts/draft-${draftUuid}`,
        {
          expectedMember: memberIdOf('alpha', 'lead'),
          base: 0,
          publish: true,
          title: 'Solstice gathering',
          description: 'Bring volunteers together.',
          audience: 'Members',
          location: 'Commons',
          startsAt: '2037-04-10T18:00:00.000Z',
          endsAt: '2037-04-10T19:30:00.000Z',
          capacity: 30,
        },
        'PUT',
      )
    ).status,
  ).toBe(204);

  const res = await member.search('solstice');
  expect(res.status).toBe(200);
  // Title prefix match ranks ahead of secondary-field match.
  expect(res.data?.tasks.map((task) => task.title)).toEqual([
    'Solstice room setup',
    'Prepare chairs',
  ]);
  expect(res.data?.playbooks.map((guide) => guide.title)).toEqual(['Solstice guide']);
  expect(res.data?.events.map((event) => [event.title, event.kind, event.upcoming])).toEqual([
    ['Solstice gathering', 'event', true],
  ]);
  expect(res.data?.people.map((person) => person.name)).toEqual(['Søren Solstice']);

  // Accent folding matches Søren and Åse with plain ASCII.
  expect((await member.search('soren ase')).data?.people.map((p) => p.name)).toEqual([
    'Søren Solstice',
  ]);
});

it('enforces task, playbook, event and people visibility and privacy rules across roles', async () => {
  const [lead, coord, member1, member2] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.coordinator'),
    signedIn('alpha.member1'),
    signedIn('alpha.member2'),
  ]);

  // 1. Tasks: lead draft + member1 suggestion.
  expect(
    (
      await lead.send('/tasks', {
        title: 'Zephyr lead draft task',
        why: '',
        done: '',
        teamId: null,
        size: 'small',
        due: null,
        playbookId: null,
        state: 'draft',
      })
    ).status,
  ).toBe(201);
  expect(
    (
      await member1.send('/tasks', {
        title: 'Zephyr member1 suggestion',
        why: 'Idea from member1.',
        done: '',
        teamId: null,
        size: 'small',
        due: null,
        playbookId: null,
        state: 'suggested',
      })
    ).status,
  ).toBe(201);

  // 2. Playbook suggestion must NEVER appear in search.
  expect(
    (
      await member1.send(
        '/playbooks/demo-alpha-meetup/suggestions',
        { id: crypto.randomUUID(), body: 'Zephyr private playbook suggestion' },
        'PUT',
      )
    ).status,
  ).toBe(204);

  // 3. Events: lead draft event + member1 proposal.
  const leadDraftUuid = crypto.randomUUID();
  expect(
    (
      await lead.send('/event-drafts', {
        expectedMember: memberIdOf('alpha', 'lead'),
        id: leadDraftUuid,
        title: 'Zephyr lead draft event',
      })
    ).status,
  ).toBe(204);
  expect(
    (
      await member1.send('/proposals', {
        id: crypto.randomUUID(),
        expectedMember: memberIdOf('alpha', 'member1'),
        title: 'Zephyr member1 proposal',
        goal: 'Test visibility.',
        audience: 'Members',
        roughDate: '2037-05-01',
        needs: 'Room',
        budgetMinor: 0,
        currency: 'DKK',
      })
    ).status,
  ).toBe(204);

  // 4. Private tables: 1:1, goal, focus session, partner, feedback — NONE may ever match!
  expect(
    (
      await lead.send('/one-on-ones', {
        id: crypto.randomUUID(),
        partnerId: memberIdOf('alpha', 'member1'),
        date: '2037-04-12',
        agenda: 'Zephyr private one-on-one agenda',
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await member1.send('/goals', {
        id: crypto.randomUUID(),
        title: 'Zephyr private season goal',
        note: '',
        sharedWithLeads: false,
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await member1.send('/sessions', {
        id: crypto.randomUUID(),
        label: 'Zephyr private focus session',
        taskId: null,
        minutes: 25,
      })
    ).status,
  ).toBe(201);
  expect(
    (
      await lead.send('/partners', {
        requestId: crypto.randomUUID(),
        name: 'Zephyr Partner Org',
        ask: 'Sponsor',
        ownerId: memberIdOf('alpha', 'lead'),
        stage: 'lead',
        contacts: [],
      })
    ).status,
  ).toBe(200);
  expect(
    (
      await member1.send('/feedback', {
        clientId: crypto.randomUUID(),
        kind: 'idea',
        body: 'Zephyr private feedback',
        page: '/alpha/home',
        appVersion: '0.1.0',
        shareNameWithMaintainers: false,
      })
    ).status,
  ).toBe(200);

  // Member2 sees ZERO Zephyr records (neither lead drafts nor member1's suggestion/proposal nor private tables).
  const m2 = (await member2.search('zephyr')).data;
  expect([m2?.tasks, m2?.playbooks, m2?.events, m2?.people]).toEqual([[], [], [], []]);

  // Member1 sees ONLY her own suggestion and her own proposal (not lead's drafts or private tables).
  const m1 = (await member1.search('zephyr')).data;
  expect(m1?.tasks.map((t) => t.title)).toEqual(['Zephyr member1 suggestion']);
  expect(m1?.playbooks).toEqual([]);
  expect(m1?.events.map((e) => [e.title, e.kind])).toEqual([
    ['Zephyr member1 proposal', 'proposal'],
  ]);
  expect(m1?.people).toEqual([]);

  // Coordinator sees both off-board tasks (can publish-tasks), but NOT lead-only event draft or proposals.
  const c = (await coord.search('zephyr')).data;
  expect(c?.tasks.map((t) => t.title)).toEqual([
    'Zephyr lead draft task',
    'Zephyr member1 suggestion',
  ]);
  expect(c?.events).toEqual([]);

  // Lead sees both off-board tasks, the draft event, and the proposal to review — and ZERO private tables.
  const l = (await lead.search('zephyr')).data;
  expect(l?.tasks.map((t) => t.title)).toEqual([
    'Zephyr lead draft task',
    'Zephyr member1 suggestion',
  ]);
  expect(l?.playbooks).toEqual([]);
  expect(l?.events.map((e) => [e.title, e.kind])).toEqual([
    ['Zephyr lead draft event', 'draft'],
    ['Zephyr member1 proposal', 'review'],
  ]);
  expect(l?.people).toEqual([]);
});

it('never leaks private member emails, hides paused/removed/unnamed members appropriately, and stays strictly chapter-isolated', async () => {
  const [lead, member1, betaMember] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.member1'),
    signedIn('beta.member1'),
  ]);

  // Member2 hides email by default (`showEmail: false`): searching their email finds nobody, even for a lead.
  expect((await lead.search('alpha.member2@nucleate.test')).data?.people).toEqual([]);
  expect((await member1.search('alpha.member2@nucleate.test')).data?.people).toEqual([]);

  // Member2 opts into showing email: now searchable by email, without returning private emails of others.
  const member2 = await signedIn('alpha.member2');
  expect(
    (
      await member2.send(
        '/me',
        {
          name: 'Anton Example',
          line: '',
          work: '',
          skills: [],
          wants: [],
          timeZone: null,
          showEmail: true,
        },
        'PUT',
      )
    ).status,
  ).toBe(200);
  expect(
    (await member1.search('alpha.member2@nucleate.test')).data?.people.map((p) => p.name),
  ).toEqual(['Anton Example']);

  // Pause member3 (`Agnes Example`): hidden from member1, visible to lead as paused with null photo and empty teams.
  expect(
    (await lead.send(`/people/${memberIdOf('alpha', 'member3')}`, { status: 'paused' }, 'PATCH'))
      .status,
  ).toBe(200);
  expect((await member1.search('Agnes')).data?.people).toEqual([]);
  expect((await lead.search('Agnes')).data?.people).toEqual([
    expect.objectContaining({
      name: 'Agnes Example',
      status: 'paused',
      photo: null,
      teams: [],
    }),
  ]);

  // Remove member2 (`Anton Example`): hidden from everyone, including lead.
  expect(
    (await lead.send(`/people/${memberIdOf('alpha', 'member2')}`, { status: 'removed' }, 'PATCH'))
      .status,
  ).toBe(200);
  expect((await lead.search('Anton')).data?.people).toEqual([]);
  expect((await member1.search('Anton')).data?.people).toEqual([]);

  // Invite and join an unnamed member: never exposed in search until they set a name.
  const unnamedEmail = 'unnamed.guest@nucleate.test';
  expect(
    (await lead.send('/invitations', { people: [{ email: unnamedEmail, role: 'member' }] })).status,
  ).toBe(201);
  const outbox = outboxSchema.parse(
    await (await ask(`/api/demo/outbox?to=${unnamedEmail}`, { headers: seed })).json(),
  );
  const token = outbox[0]?.link.split('#')[1];
  expect(
    (
      await ask('/api/invitation', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      })
    ).status,
  ).toBe(200);
  expect((await lead.search('unnamed')).data?.people).toEqual([]);

  // Strict chapter isolation: Alpha never sees Beta, Beta never sees Alpha.
  expect((await member1.search('Spring open house')).data?.events).toEqual([]);
  expect((await member1.search('Birk')).data?.people).toEqual([]);
  expect((await betaMember.search('Winter welcome evening')).data?.events).toEqual([]);
  expect((await betaMember.search('Alma')).data?.people).toEqual([]);
});

it('caps each group to perGroup results and reports more when truncated', async () => {
  const lead = await signedIn('alpha.lead');
  for (let i = 1; i <= searchLimits.perGroup + 3; i += 1) {
    expect(
      (
        await lead.send('/tasks', {
          title: `Aurora batch task ${String(i).padStart(2, '0')}`,
          why: 'Batch test.',
          done: 'Done.',
          teamId: null,
          size: 'small',
          due: null,
          playbookId: null,
          state: 'open',
        })
      ).status,
    ).toBe(201);
  }

  const res = await lead.search('aurora batch');
  expect(res.status).toBe(200);
  expect(res.data?.tasks).toHaveLength(searchLimits.perGroup);
  expect(res.data?.more).toEqual({
    tasks: true,
    playbooks: false,
    events: false,
    people: false,
  });
});
