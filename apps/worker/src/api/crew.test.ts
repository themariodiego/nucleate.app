import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import { tasksSchema } from '@nucleate/shared';
import { crewSchema } from '@nucleate/shared/crew';
import worker from '../index';

const origin = 'https://nucleate.test';
const path = '/api/c/alpha/events/alpha-poster/crew';
const ask = (at: string, init?: RequestInit) => worker.fetch(new Request(origin + at, init), env);
async function signed(who: string) {
  const door = await ask('/api/demo/session/' + who, {
    method: 'POST',
    headers: { Origin: origin },
  });
  const headers = {
    Origin: origin,
    Cookie: door.headers.getSetCookie()[0]?.split(';')[0] ?? '',
    'Content-Type': 'application/json',
  };
  const id = 'member-demo-' + who;
  return {
    id,
    headers,
    read: (at = path, expected?: string) =>
      ask(at, { headers: { ...headers, ...(expected && { 'X-Expected-Member': expected }) } }),
    write: (change: object, at = path) =>
      ask(at, { method: 'PUT', headers, body: JSON.stringify({ expectedMember: id, ...change }) }),
  };
}
afterEach(() => {
  vi.restoreAllMocks();
});
const role = () => ({ kind: 'role', id: crypto.randomUUID(), name: 'Door' });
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

it('limits management to the actual event owner and atomically gives a role to one active member', async () => {
  const [owner, lead, member, beta] = await Promise.all(
    ['alpha.member1', 'alpha.lead', 'alpha.member2', 'beta.lead'].map(signed),
  );
  if (!owner || !lead || !member || !beta) throw Error('missing demo members');
  const added = role();
  expect((await ask(path)).status).toBe(401);
  expect((await beta.read()).status).toBe(404);
  expect((await beta.write(added)).status).toBe(404);
  expect((await owner.write(added, path.replace('alpha-poster', 'alpha-draft'))).status).toBe(404);
  expect((await lead.write(added)).status).toBe(403);
  expect((await member.write({ ...added, expectedMember: owner.id })).status).toBe(412);
  for (const result of await Promise.all([owner.write(added), owner.write(added)]))
    expect(result.status).toBe(200);
  expect((await owner.write({ ...added, name: 'Lights' })).status).toBe(409);
  const claim = { kind: 'claim', id: added.id };
  const results = await Promise.all([lead.write(claim), member.write(claim)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await (results[0].ok ? lead : member).write(claim)).status).toBe(200);
  const view = crewSchema.parse(await (await member.read()).json());
  expect(view.roles).toHaveLength(1);
  expect(view.roles[0]?.holder).toBeTruthy();
  expect(view.budget).toBeNull();
  expect((await member.write(claim, path.replace('alpha-poster', 'alpha-welcome'))).status).toBe(
    404,
  );
});

it('refuses a replacement member’s private read before returning any crew data', async () => {
  const owner = await signed('alpha.member1');
  const member = await signed('alpha.member2');
  for (const [session, expected] of [
    [owner, member],
    [member, owner],
  ] as const) {
    const refused = await session.read(path, expected.id);
    expect(refused.status).toBe(412);
    expect(await refused.text()).toBe('');
    expect(crewSchema.parse(await (await session.read(path, session.id)).json()).memberId).toBe(
      session.id,
    );
  }
});

it('creates one durable set of open, linked tasks, even for an owner without general publishing rights', async () => {
  const owner = await signed('alpha.member1');
  const lead = await signed('alpha.lead');
  expect((await lead.write({ kind: 'checklist' })).status).toBe(403);
  const asked = { kind: 'checklist' };
  for (const result of await Promise.all([owner.write(asked), owner.write(asked)]))
    expect(result.status).toBe(200);
  const board = tasksSchema.parse(await (await owner.read('/api/c/alpha/tasks')).json());
  expect(
    board.tasks
      .filter((t) => t.event?.id === 'alpha-poster')
      .map((t) => [t.title, t.state, t.event?.title])
      .sort(),
  ).toEqual([
    ['Prepare the room', 'open', 'Poster exchange'],
    ['Welcome attendees', 'open', 'Poster exchange'],
  ]);
});

it('keeps the approved snapshot fixed, scopes budget lines and distinguishes missing approval from zero', async () => {
  const owner = await signed('alpha.member1');
  const lead = await signed('alpha.lead');
  const budget = async () => crewSchema.parse(await (await owner.read()).json()).budget;
  const line = {
    kind: 'line',
    id: crypto.randomUUID(),
    name: 'Badges',
    planned: 1001,
    spent: 999,
    currency: 'DKK',
  };
  expect((await owner.write({ ...line, approvedBudgetMinor: 8800 })).status).toBe(400);
  expect((await owner.write({ ...line, spent: 0.1 })).status).toBe(400);
  expect((await owner.write({ ...line, currency: 'EUR' })).status).toBe(409);
  expect((await lead.write(line)).status).toBe(403);
  expect((await budget())?.approved).toBe(20000);
  expect((await owner.write(line)).status).toBe(200);
  expect((await owner.write(line)).status).toBe(200);
  expect((await owner.write({ ...line, spent: 7 })).status).toBe(409);
  expect((await budget())?.lines).toEqual([
    { id: line.id, name: line.name, planned: 1001, spent: 999 },
  ]);
  const direct = crewSchema.parse(
    await (await lead.read(path.replace('alpha-poster', 'alpha-welcome'))).json(),
  );
  expect(direct.budget?.approved).toBeNull();
  await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage: { sql } }) => {
    sql.exec("UPDATE events SET approved_budget_minor = 0 WHERE id = 'alpha-poster'");
  });
  expect((await budget())?.approved).toBe(0);
});

it('checks stale spent edits and caps each total before writing', async () => {
  const owner = await signed('alpha.member1');
  const first = { id: crypto.randomUUID(), name: 'Badges', planned: 1000, spent: 80 };
  const line = { kind: 'line', currency: 'DKK', ...first };
  expect((await owner.write(line)).status).toBe(200);
  const edit = { ...line, before: first, spent: 50 };
  expect((await owner.write(edit)).status).toBe(200);
  expect((await owner.write(edit)).status).toBe(200);
  expect((await owner.write({ ...edit, spent: 90 })).status).toBe(409);
  expect(
    (await owner.write({ ...line, id: crypto.randomUUID(), planned: 999_999_999_999 })).status,
  ).toBe(409);
  expect(crewSchema.parse(await (await owner.read()).json()).budget?.lines).toEqual([
    { ...first, spent: 50 },
  ]);
});

it.each(['paused', 'removed'] as const)(
  'releases only future crew assignments when a member is %s',
  async (status) => {
    const now = new Date('2028-01-01T12:00:00Z');
    vi.spyOn(clock, 'now').mockReturnValue(now);
    const store = env.CHAPTER.getByName('demo-alpha');
    const [owner, holder, replacement] = await Promise.all(
      ['alpha.member1', 'alpha.member2', 'alpha.lead'].map(signed),
    );
    if (!owner || !holder || !replacement) throw Error('missing members');
    const future = role();
    await runInDurableObject(store, (_, { storage: { sql } }) => {
      sql.exec("UPDATE events SET starts_at=? WHERE id='alpha-poster'", now.getTime() + 1);
      sql.exec("UPDATE events SET starts_at=? WHERE id='alpha-welcome'", now.getTime());
      sql.exec(
        "INSERT INTO event_roles (id,event_id,name,holder_id) VALUES ('history','alpha-welcome','Host',?)",
        holder.id,
      );
    });
    expect((await owner.write(future)).ok).toBe(true);
    expect((await holder.write({ kind: 'claim', id: future.id })).ok).toBe(true);
    expect(
      (
        await ask('/api/c/alpha/people/' + holder.id, {
          method: 'PATCH',
          headers: replacement.headers,
          body: JSON.stringify({ status }),
        })
      ).status,
    ).toBe(200);
    expect((await replacement.write({ kind: 'claim', id: future.id })).status).toBe(200);
    await runInDurableObject(store, (_, { storage: { sql } }) => {
      expect(sql.exec("SELECT holder_id FROM event_roles WHERE id='history'").one()).toEqual({
        holder_id: holder.id,
      });
    });
  },
);

it('opens a 0034 chapter by releasing only previously inactive holders of future roles', async () => {
  const store = env.CHAPTER.getByName('demo-alpha');
  await runInDurableObject(store, (_, { storage: { sql } }) => {
    sql.exec("UPDATE events SET starts_at=? WHERE id='alpha-welcome'", Date.now() - 60_000);
    sql.exec("UPDATE events SET starts_at=? WHERE id='alpha-poster'", Date.now() + 86_400_000);
    for (const [person, status] of [
      ['member1', 'paused'],
      ['member2', 'removed'],
      ['lead', 'active'],
    ] as const) {
      const member = 'member-demo-alpha.' + person;
      sql.exec('UPDATE members SET status=? WHERE id=?', status, member);
      for (const event of ['alpha-welcome', 'alpha-poster'])
        sql.exec(
          'INSERT INTO event_roles (id,event_id,name,holder_id) VALUES (?,?,?,?)',
          event + '-' + person,
          event,
          'Host',
          member,
        );
    }
    sql.exec(
      'DELETE FROM __drizzle_migrations WHERE created_at > (SELECT created_at FROM __drizzle_migrations ORDER BY created_at LIMIT 1 OFFSET 34)',
    );
  });
  await evictDurableObject(store);
  await store.crewFor('demo-alpha.lead', 'alpha-poster');
  await runInDurableObject(store, (_, { storage: { sql } }) => {
    for (const event of ['alpha-welcome', 'alpha-poster']) {
      const holders = sql
        .exec('SELECT holder_id FROM event_roles WHERE event_id=? ORDER BY id', event)
        .toArray()
        .map((r) => r.holder_id);
      expect(holders).toEqual([
        'member-demo-alpha.lead',
        event === 'alpha-welcome' ? 'member-demo-alpha.member1' : null,
        event === 'alpha-welcome' ? 'member-demo-alpha.member2' : null,
      ]);
    }
  });
});
