import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import { proposalListSchema, proposalSchema } from '@nucleate/shared';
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
        headers: { Authorization: 'Bearer ' + env.SEED_TOKEN },
      })
    ).status,
  ).toBe(204);
});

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
