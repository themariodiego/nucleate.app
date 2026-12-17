import { evictDurableObject, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { removeWrap } from './migration-fixtures';
import { clock } from '../clock';
import { feedSchema, tasksSchema } from '@nucleate/shared';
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
        headers: { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` },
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
      sql.exec(
        "UPDATE events SET starts_at=?, ends_at=? WHERE id='alpha-poster'",
        now.getTime() + 1,
        now.getTime() + 3600000,
      );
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
    removeWrap(sql);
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

it('checks in confirmed attendees only between chapter midnight and the end, for crew or owner', async () => {
  const timing = vi.spyOn(clock, 'now').mockReturnValue(new Date('2030-01-03T22:59:59Z'));
  const owner = await signed('alpha.member1');
  const crew = await signed('alpha.member2');
  const guest = await signed('alpha.lead');
  const elsewhere = await signed('beta.lead');
  const start = new Date('2030-01-04T22:00:00Z');
  const end = new Date('2030-01-05T01:00:00Z');
  const chapter = env.CHAPTER.getByName('demo-alpha');
  await runInDurableObject(chapter, (_, { storage: { sql } }) => {
    sql.exec(
      "UPDATE events SET starts_at=?, ends_at=?, capacity=1 WHERE id='alpha-poster'",
      +start,
      +end,
    );
  });
  timing.mockReturnValue(new Date('2030-01-03T22:59:59Z'));
  const zone = await ask('/api/c/alpha/settings', {
    method: 'PATCH',
    headers: guest.headers,
    body: JSON.stringify({ timeZone: 'Europe/Copenhagen' }),
  });
  expect(zone.ok).toBe(true);
  for (const person of [guest, owner])
    expect((await person.write({ joined: true }, path.replace('/crew', '/signup'))).status).toBe(
      200,
    );
  const assigned = role();
  expect((await owner.write(assigned)).status).toBe(200);
  expect((await crew.write({ kind: 'claim', id: assigned.id })).status).toBe(200);
  const tick = { kind: 'attendance', attendee: guest.id, present: true };
  await expect((await crew.read()).json()).resolves.toMatchObject({ checkIn: null });
  expect((await crew.write(tick)).status).toBe(409);
  timing.mockReturnValue(new Date('2030-01-03T23:00:00Z'));
  expect((await guest.write(tick)).status).toBe(403);
  expect((await elsewhere.write(tick)).status).toBe(404);
  expect((await crew.write({ ...tick, expectedMember: guest.id })).status).toBe(412);
  expect((await crew.write({ ...tick, attendee: owner.id })).status).toBe(404);
  for (const r of await Promise.all([crew.write(tick), crew.write(tick)]))
    expect(r.status).toBe(200);
  expect(await (await owner.read()).json()).toMatchObject({
    checkIn: [{ id: guest.id, present: true }],
  });
  expect(await (await guest.read()).json()).toMatchObject({ checkIn: null });
  expect((await owner.write({ ...tick, present: false })).status).toBe(200);
  timing.mockReturnValue(new Date(+end - 1));
  expect((await crew.write(tick)).status).toBe(200);
  timing.mockReturnValue(end);
  expect((await crew.write(tick)).status).toBe(409);
  expect(await (await owner.read()).json()).toMatchObject({ checkIn: null, wrapCount: 1 });
});

it('opens on the first real instant of an event date that skips local midnight', async () => {
  const opens = Date.parse('2026-09-06T04:00:00Z'); // Santiago jumps from 23:59 to 01:00.
  const ends = opens + 12 * 3_600_000;
  const clockAt = vi.spyOn(clock, 'now').mockReturnValue(new Date(opens - 1));
  const owner = await signed('alpha.member1');
  const lead = await signed('alpha.lead');
  const zone = await ask('/api/c/alpha/settings', {
    method: 'PATCH',
    headers: lead.headers,
    body: JSON.stringify({ timeZone: 'America/Santiago' }),
  });
  expect(zone.ok).toBe(true);
  await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage: { sql } }) => {
    sql.exec(
      "UPDATE events SET starts_at=?, ends_at=? WHERE id='alpha-poster'",
      ends - 3_600_000,
      ends,
    );
  });
  for (const time of [opens - 60_000, opens - 1, opens, opens + 1]) {
    clockAt.mockReturnValue(new Date(time));
    const view = crewSchema.parse(await (await owner.read()).json());
    expect(view.nextBoundaryInMs).toBe((time < opens ? opens : ends) - time);
    expect(view.checkIn === null).toBe(time < opens);
  }
});

it('publishes once at the end, credits distinct holders and preserves the existing event publication and feedback', async () => {
  const owner = await signed('alpha.lead');
  const crew = await signed('alpha.member2');
  const second = await signed('alpha.coordinator');
  const url = path.replace('alpha-poster', 'alpha-welcome');
  const report = {
    kind: 'wrap',
    attended: 12,
    worked: 'The room was ready.',
    change: 'Bring more markers.',
  };
  for (const holder of [crew, crew, second]) {
    const added = role();
    expect((await owner.write(added, url)).status).toBe(200);
    expect((await holder.write({ kind: 'claim', id: added.id }, url)).status).toBe(200);
  }
  const feed = async (person: typeof owner) =>
    feedSchema.parse(await (await person.read('/api/c/alpha/feed')).json());
  const original = '/api/c/alpha/feed/publication-alpha-welcome';
  expect((await crew.write({ on: true }, original + '/cheer')).status).toBe(200);
  expect(
    (
      await ask(original + '/comments', {
        method: 'PUT',
        headers: crew.headers,
        body: JSON.stringify({ id: crypto.randomUUID(), body: 'I will bring badges.' }),
      })
    ).status,
  ).toBe(200);
  const before = await feed(crew);
  const event = await (await owner.read(url.replace('/crew', ''))).json<{ endsAt: string }>();
  const end = new Date(event.endsAt);
  const time = vi.spyOn(clock, 'now').mockReturnValue(new Date(+end - 1));
  expect((await owner.write(report, url)).status).toBe(409);
  time.mockReturnValue(end);
  expect((await crew.write(report, url)).status).toBe(403);
  expect((await owner.write({ ...report, attended: -1 }, url)).status).toBe(400);
  expect((await owner.write({ ...report, worked: '   ' }, url)).status).toBe(400);
  for (const r of await Promise.all([owner.write(report, url), owner.write(report, url)]))
    expect(r.status).toBe(200);
  expect((await owner.write({ ...report, attended: 8 }, url)).status).toBe(409);
  for (const person of [crew, second]) {
    const after = await feed(person);
    expect(after.mine.filter((a) => a.kind === 'event-crew')).toMatchObject([
      { xp: 15, event: { id: 'alpha-welcome' } },
    ]);
    expect(after.items.filter((i) => i.kind === 'wrap-up')).toHaveLength(1);
    expect(
      after.items.find((item) => item.id === 'publication-alpha-welcome')?.feedback,
    ).toMatchObject({ cheers: 1, comments: 1 });
  }
  expect((await feed(crew)).xp).toBe(before.xp + 15);
  expect((await feed(owner)).mine.filter((a) => a.kind === 'event-crew')).toHaveLength(0);
});

it('releases a checked-in reservation and promotes the waiter while retaining who actually came', async () => {
  const now = new Date('2030-03-01T10:00:00Z');
  const clockAt = vi.spyOn(clock, 'now').mockReturnValue(now);
  const owner = await signed('alpha.member1');
  const guest = await signed('alpha.member2');
  const waiter = await signed('alpha.lead');
  const signup = path.replace('/crew', '/signup');
  const end = new Date(+now + 120 * 60_000);
  await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_, { storage: { sql } }) => {
    sql.exec(
      "UPDATE events SET starts_at=?, ends_at=?, capacity=1 WHERE id='alpha-poster'",
      +now + 60_000,
      +end,
    );
  });
  expect(await (await guest.write({ joined: true }, signup)).json()).toMatchObject({
    signup: 'confirmed',
  });
  expect(await (await waiter.write({ joined: true }, signup)).json()).toMatchObject({
    signup: 'waiting',
  });
  const tick = { kind: 'attendance', attendee: guest.id, present: true };
  expect((await owner.write(tick)).ok).toBe(true);
  expect(await (await guest.write({ joined: false }, signup)).json()).toMatchObject({
    signup: null,
    placesLeft: 0,
  });
  expect(await (await waiter.read(path.replace('/crew', ''))).json()).toMatchObject({
    signup: 'confirmed',
  });
  expect(await (await owner.read()).json()).toMatchObject({
    checkIn: [{ id: waiter.id, present: false }],
    checkInCount: 1,
  });
  expect((await owner.write(tick)).status).toBe(404);
  const rejoined = await guest.write({ joined: true }, signup);
  expect(await rejoined.json()).toMatchObject({ signup: 'waiting' });
  expect((await owner.write(tick)).status).toBe(404);
  expect((await guest.write({ joined: false }, signup)).ok).toBe(true);
  clockAt.mockReturnValue(end);
  expect(await (await owner.read()).json()).toMatchObject({ wrapCount: 1 });
});
