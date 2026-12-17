import { removeCrew, removeProposalDecisions } from './migration-fixtures';
import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it, onTestFinished, vi } from 'vitest';
import { feedSchema, proposalListSchema, proposalSchema } from '@nucleate/shared';
import { planningListSchema } from '@nucleate/shared/event-planning';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const path = '/api/c/alpha/proposals';
const store = env.CHAPTER.getByName('demo-alpha');
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const who = async (person: string) => {
  const door = await ask('/api/demo/session/alpha.' + person, {
    method: 'POST',
    headers: { Origin: origin },
  });
  expect(door.status).toBe(204);
  return {
    Origin: origin,
    Cookie: door.headers.getSetCookie()[0]?.split(';')[0] ?? '',
    'Content-Type': 'application/json',
  };
};
const fields = {
  title: 'Skills exchange',
  goal: 'Share ideas',
  audience: 'Volunteers',
  roughDate: '2028-02-29',
  needs: 'A room',
  budgetMinor: 12550,
  currency: 'DKK',
};
const submission = () => ({
  ...fields,
  expectedMember: 'member-demo-alpha.member2',
  id: crypto.randomUUID(),
});
const post = (headers: HeadersInit, body: unknown) =>
  ask(path, { headers, method: 'POST', body: JSON.stringify(body) });

beforeEach(async () => {
  expect(
    (
      await ask('/api/demo/reset', {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` },
      })
    ).status,
  ).toBe(204);
});

it.each([path, path + '/alpha-lab'])(
  'checks the expected member before returning %s and leaves session cookies to ordinary reads',
  async (url) => {
    const now = vi.spyOn(clock, 'now').mockReturnValue(new Date('2037-03-26T14:00:00Z'));
    onTestFinished(() => {
      now.mockRestore();
    });
    const owner = await who('member1');
    const member = 'member-demo-alpha.member1';
    const bound = { ...owner, 'X-Expected-Member': member };
    now.mockReturnValue(new Date('2037-03-28T14:00:00Z'));

    const same = await ask(url, { headers: bound });
    expect(same.status).toBe(200);
    expect(await same.json()).toMatchObject({ memberId: member });
    expect(same.headers.has('Set-Cookie')).toBe(false);
    const changed = await ask(url, {
      headers: { ...owner, 'X-Expected-Member': 'member-demo-alpha.member3' },
    });
    expect(changed.status).toBe(412);
    expect(await changed.text()).toBe('');
    expect(changed.headers.has('Set-Cookie')).toBe(false);

    const ordinary = await ask(url, { headers: owner });
    expect(ordinary.status).toBe(200);
    expect(ordinary.headers.has('Set-Cookie')).toBe(true);
    expect((await ask('/api/session', { headers: owner, method: 'DELETE' })).status).toBe(204);
    const signedOut = await ask(url, { headers: bound });
    expect(signedOut.status).toBe(401);
    expect(signedOut.headers.has('Set-Cookie')).toBe(false);
  },
);

it('keeps one proposal across retries and protects its content, owner and initial status', async () => {
  const headers = await who('member2');
  const data = submission();
  const result = await Promise.all([post(headers, data), post(headers, data)]);
  expect(result.every((r) => r.ok)).toBe(true);
  expect((await post(headers, { ...data, title: 'Replacement' })).status).toBe(409);
  expect(
    (await post(headers, { ...submission(), expectedMember: 'member-demo-alpha.member1' })).status,
  ).toBe(412);
  for (const changed of [
    { status: 'approved' },
    { comments: [] },
    { proposerId: 'another' },
    { budgetMinor: -1 },
    { budgetMinor: 0.1 },
    { roughDate: '2027-02-29' },
    { title: '  ' },
  ]) {
    expect((await post(headers, { ...submission(), ...changed })).status).toBe(400);
  }
  expect((await post(headers, { ...submission(), currency: 'USD' })).status).toBe(409);
  const own = proposalListSchema.parse(await (await ask(path, { headers })).json());
  expect(own).toHaveProperty('memberId', data.expectedMember);
  expect(own.proposals).toEqual([{ id: data.id, title: data.title, status: 'proposed' }]);
  const detail = async () =>
    proposalSchema.parse(await (await ask(path + '/' + data.id, { headers })).json());
  expect(await detail()).toMatchObject({
    ...fields,
    memberId: data.expectedMember,
    status: 'proposed',
    comments: [],
  });
  for (const person of ['member1', 'lead']) {
    const other = await who(person);
    expect((await ask(path + '/' + data.id, { headers: other })).status).toBe(404);
    expect(
      proposalListSchema
        .parse(await (await ask(path, { headers: other })).json())
        .proposals.map((p) => p.id),
    ).not.toContain(data.id);
  }
  await runInDurableObject(store, (_, { storage: { sql } }) => {
    sql.exec("UPDATE proposals SET status='declined' WHERE id=?", data.id);
    for (const [id, body, time] of [
      ['b', 'We cannot book the room.', 2],
      ['a', 'Checking the venue.', 1],
    ] as const) {
      sql.exec(
        'INSERT INTO proposal_comments (id,proposal_id,author_id,body,created_at) VALUES (?,?,?,?,?)',
        id,
        data.id,
        'member-demo-alpha.lead',
        body,
        time,
      );
    }
  });
  expect(await detail()).toMatchObject({
    status: 'declined',
    comments: [
      { author: 'Asta Example', body: 'Checking the venue.' },
      { author: 'Asta Example', body: 'We cannot book the room.' },
    ],
  });
  expect((await post(headers, data)).ok).toBe(true);
  expect((await detail()).status).toBe('declined');
});

it('snapshots the chapter currency so a settings change never relabels a submitted estimate', async () => {
  const headers = await who('member2');
  const data = submission();
  expect((await post(headers, data)).ok).toBe(true);
  const lead = await who('lead');
  expect(
    (
      await ask('/api/c/alpha/settings', {
        headers: lead,
        method: 'PATCH',
        body: JSON.stringify({ name: 'Alpha events' }),
      })
    ).ok,
  ).toBe(true);
  await runInDurableObject(store, (_, { storage: { sql } }) => {
    sql.exec("UPDATE settings SET currency='JPY'");
  });
  expect(proposalListSchema.parse(await (await ask(path, { headers })).json()).currency).toBe(
    'JPY',
  );
  expect((await post(headers, submission())).status).toBe(409);
  expect((await post(headers, data)).ok).toBe(true);
  expect(
    proposalSchema.parse(await (await ask(path + '/' + data.id, { headers })).json()).currency,
  ).toBe('DKK');
  expect((await post(headers, { ...submission(), currency: 'JPY', budgetMinor: 0 })).ok).toBe(true);
});

it('binds reviews to a lead, serializes decisions, snapshots the approved estimate and keeps the draft private', async () => {
  const author = await who('member2');
  const lead = await who('lead');
  const other = await who('member1');
  const data = submission();
  await post(author, data);
  const review = '/api/c/alpha/proposal-reviews/' + data.id;
  const decision = (headers: HeadersInit, body: unknown) =>
    ask(review, { headers, method: 'POST', body: JSON.stringify(body) });
  const approval = { expectedMember: 'member-demo-alpha.lead', base: 0, action: 'approve' };
  expect((await ask(review, { headers: author })).status).toBe(404);
  expect((await decision(other, approval)).ok).toBe(false);
  expect((await decision(lead, { ...approval, expectedMember: data.expectedMember })).status).toBe(
    412,
  );
  expect((await decision(lead, { ...approval, action: 'decline', message: ' ' })).status).toBe(400);
  const first = await Promise.all([decision(lead, approval), decision(lead, approval)]);
  expect(first.map((r) => r.status)).toEqual([204, 204]);
  expect(await (await ask(review, { headers: lead })).json()).toMatchObject({
    status: 'second',
    version: 1,
  });
  await ask('/api/c/alpha/settings', {
    headers: lead,
    method: 'PATCH',
    body: JSON.stringify({
      expectedMember: approval.expectedMember,
      currency: 'JPY',
      budgetLimitMinor: 999999,
    }),
  });
  expect((await decision(lead, { ...approval, base: 1 })).status).toBe(409);
  expect(
    (
      await ask('/api/c/alpha/people/member-demo-alpha.member1', {
        headers: lead,
        method: 'PATCH',
        body: JSON.stringify({ role: 'lead' }),
      })
    ).ok,
  ).toBe(true);
  const second = { ...approval, base: 1, expectedMember: 'member-demo-alpha.member1' };
  const question = {
    ...second,
    action: 'question',
    message: 'Who has the keys?',
    commentId: crypto.randomUUID(),
  };
  expect((await decision(other, question)).status).toBe(204);
  expect(await (await ask(review, { headers: lead })).json()).toMatchObject({
    status: 'second',
    firstLeadId: approval.expectedMember,
    version: 2,
    comments: [{ id: question.commentId, body: question.message }],
  });
  expect((await decision(lead, { ...approval, base: 2 })).status).toBe(409);
  second.base = 2;
  const answers = await Promise.all([
    decision(other, second),
    decision(lead, { ...approval, base: 0, action: 'decline', message: 'Too late' }),
  ]);
  expect(answers.map((r) => r.status)).toEqual([204, 409]);
  expect((await decision(other, second)).status).toBe(204);
  expect((await decision(other, question)).status).toBe(204);
  const drafts = planningListSchema.parse(
    await (await ask('/api/c/alpha/event-drafts', { headers: author })).json(),
  );
  const owned = drafts.items.filter((d) => d.title === data.title);
  expect(owned).toHaveLength(1);
  const id = owned[0]?.id ?? '';
  expect(
    await (await ask('/api/c/alpha/event-drafts/' + id, { headers: author })).json(),
  ).toMatchObject({
    ownerId: data.expectedMember,
    approvedBudgetMinor: data.budgetMinor,
    budgetCurrency: 'DKK',
  });
  expect((await ask('/api/c/alpha/events/' + id, { headers: author })).status).toBe(404);
});

it.each([
  ['unset zero', null, 'DKK', 0, 'approved'],
  ['equal', 100, 'DKK', 100, 'approved'],
  ['above', 100, 'DKK', 101, 'second'],
  ['different currency', 999999, 'JPY', 1, 'second'],
] as const)(
  'applies the budget threshold: %s',
  async (_label, budgetLimitMinor, currency, budgetMinor, status) => {
    const author = await who('member2'),
      lead = await who('lead');
    const data = { ...submission(), budgetMinor };
    await post(author, data);
    expect(
      (
        await ask('/api/c/alpha/settings', {
          headers: lead,
          method: 'PATCH',
          body: JSON.stringify({
            expectedMember: 'member-demo-alpha.lead',
            currency,
            budgetLimitMinor,
          }),
        })
      ).ok,
    ).toBe(true);
    const path = '/api/c/alpha/proposal-reviews/' + data.id;
    expect(
      (
        await ask(path, {
          headers: lead,
          method: 'POST',
          body: JSON.stringify({
            expectedMember: 'member-demo-alpha.lead',
            base: 0,
            action: 'approve',
          }),
        })
      ).status,
    ).toBe(204);
    expect(await (await ask(path, { headers: lead })).json()).toMatchObject({ status });
  },
);

it('upgrades a populated 0031 chapter without altering event publication, review comments, ownership or currency', async () => {
  const author = await who('member2'),
    lead = await who('lead'),
    data = submission();
  await post(author, data);
  await ask('/api/c/alpha/settings', {
    headers: lead,
    method: 'PATCH',
    body: JSON.stringify({ name: 'Alpha events' }),
  });
  await runInDurableObject(store, (_, { storage: { sql } }) => {
    removeProposalDecisions(sql);
    sql.exec("UPDATE settings SET currency='JPY'");
    sql.exec('DELETE FROM __drizzle_migrations WHERE created_at > ?', 1796215973486);
  });
  await evictDurableObject(store);
  const review = await ask('/api/c/alpha/proposal-reviews/' + data.id, { headers: lead });
  expect(await review.json()).toMatchObject({
    title: data.title,
    currency: 'DKK',
    version: 0,
    firstLeadId: null,
    status: 'proposed',
  });
  expect(
    await (await ask('/api/c/alpha/proposal-reviews/alpha-lab', { headers: lead })).json(),
  ).toMatchObject({ comments: [{ body: 'How many tables will you need?' }] });
  expect(
    await (await ask('/api/c/alpha/event-drafts/alpha-draft', { headers: lead })).json(),
  ).toMatchObject({
    approvedBudgetMinor: null,
    budgetCurrency: 'DKK',
    ownerId: 'member-demo-alpha.lead',
    publishedAt: null,
  });
  expect(await (await ask('/api/c/alpha/settings', { headers: lead })).json()).toMatchObject({
    settings: { currency: 'JPY', budgetLimitMinor: null },
  });
  expect((await ask('/api/c/alpha/events/alpha-welcome', { headers: author })).ok).toBe(true);
});

it('protects unpublished drafts, rejects crossed edits and publishes exactly one feed entry', async () => {
  const lead = await who('lead'),
    other = await who('member1');
  const expectedMember = 'member-demo-alpha.lead';
  const id = crypto.randomUUID(),
    draftId = 'draft-' + id;
  const path = '/api/c/alpha/event-drafts';
  const write = (method: string, path: string, headers: HeadersInit, body: unknown) =>
    ask(path, { method, headers, body: JSON.stringify(body) });
  const create = { id, title: 'Volunteer welcome', expectedMember };
  expect(
    (await write('POST', path, other, { ...create, expectedMember: 'member-demo-alpha.member1' }))
      .status,
  ).toBe(404);
  expect((await write('POST', path, lead, create)).status).toBe(204);
  expect((await write('POST', path, lead, create)).status).toBe(204);
  expect((await write('POST', path, lead, { ...create, title: 'Another title' })).status).toBe(409);
  const detail = path + '/' + draftId;
  expect((await ask(detail, { headers: other })).status).toBe(404);
  const fields = {
    expectedMember,
    base: 0,
    publish: false,
    title: 'New volunteers',
    location: 'Room one',
    description: 'Meet the team',
    audience: 'Members',
    capacity: 8,
    startsAt: '2028-04-15T12:00:00.000Z',
    endsAt: '2028-04-15T13:00:00.000Z',
  };
  expect((await write('PUT', detail, lead, fields)).status).toBe(204);
  const equivalent = {
    ...fields,
    startsAt: '2028-04-15T12:00:00Z',
    endsAt: '2028-04-15T13:00:00Z',
  };
  expect((await write('PUT', detail, lead, equivalent)).status).toBe(204);
  expect(
    (await write('PUT', detail, lead, { ...equivalent, startsAt: '2028-04-15T12:00:00.001Z' }))
      .status,
  ).toBe(409);
  expect((await write('POST', path, lead, create)).status).toBe(204);
  expect((await write('POST', path, lead, { ...create, title: fields.title })).status).toBe(409);
  expect((await write('PUT', detail, lead, { ...fields, title: 'Stale title' })).status).toBe(409);
  expect(
    (
      await write('PUT', detail, other, {
        ...fields,
        base: 1,
        expectedMember: 'member-demo-alpha.member1',
      })
    ).status,
  ).toBe(404);
  expect(
    (await write('PUT', detail, lead, { ...fields, base: 1, publish: true, capacity: 0 })).status,
  ).toBe(400);
  const publish = () => write('PUT', detail, lead, { ...fields, base: 1, publish: true });
  expect((await Promise.all([publish(), publish()])).map((r) => r.status)).toEqual([204, 204]);
  expect((await ask('/api/c/alpha/events/' + draftId, { headers: other })).ok).toBe(true);
  const feed = feedSchema.parse(await (await ask('/api/c/alpha/feed', { headers: other })).json());
  expect(feed.items.filter((i) => i.id === 'publication-' + draftId)).toHaveLength(1);
});

it('retains the title available for a direct draft upgraded from 0032', async () => {
  const lead = await who('lead');
  const path = '/api/c/alpha/event-drafts';
  const input = {
    id: crypto.randomUUID(),
    expectedMember: 'member-demo-alpha.lead',
    title: 'Room booking',
  };
  const create = (title: string) =>
    ask(path, { headers: lead, method: 'POST', body: JSON.stringify({ ...input, title }) });
  expect((await create(input.title)).status).toBe(204);
  await runInDurableObject(store, (_, { storage: { sql } }) => {
    removeCrew(sql);
    sql.exec('ALTER TABLE events DROP COLUMN creation_title');
    sql.exec('DELETE FROM __drizzle_migrations WHERE created_at > 1796237200170');
  });
  await evictDurableObject(store);
  expect((await create(input.title)).status).toBe(204);
  expect((await create('Another event')).status).toBe(409);
  expect(await (await ask(path + '/draft-' + input.id, { headers: lead })).json()).toMatchObject({
    title: input.title,
    version: 0,
  });
});
