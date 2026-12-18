import { goalsSchema } from '@nucleate/shared/goals';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

// Season goals (story 9.2, R20): up to three goals per member per season, per-goal lead
// visibility (private by default), and linking on-board tasks under a goal.

const origin = 'https://nucleate.test';
const thursday = '2037-03-26T09:00:00Z';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
const at = (moment: string | number) => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(moment));
};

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
  const send = (path: string, body?: unknown, method = 'POST', extra?: Record<string, string>) =>
    ask('/api/c/alpha' + path, {
      method,
      headers: { ...headers, ...extra },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  const read = async (extra?: Record<string, string>) => {
    const response = await ask('/api/c/alpha/goals', { headers: { ...headers, ...extra } });
    return { response, data: response.ok ? goalsSchema.parse(await response.json()) : undefined };
  };
  return {
    send,
    read,
    goals: async () => {
      const { response, data } = await read();
      expect(response.status).toBe(200);
      if (!data) throw new Error('Expected goals payload');
      return data;
    },
    create: (body: unknown, extra?: Record<string, string>) => send('/goals', body, 'POST', extra),
    update: (id: string, body: unknown, extra?: Record<string, string>) =>
      send(`/goals/${id}`, body, 'PATCH', extra),
    remove: (id: string, extra?: Record<string, string>) =>
      send(`/goals/${id}`, undefined, 'DELETE', extra),
    link: (goalId: string, taskId: string, extra?: Record<string, string>) =>
      send(`/goals/${goalId}/tasks`, { taskId }, 'POST', extra),
    unlink: (goalId: string, taskId: string, extra?: Record<string, string>) =>
      send(`/goals/${goalId}/tasks/${taskId}`, undefined, 'DELETE', extra),
  };
}

const fourOfAlpha = () =>
  Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.coordinator'),
    signedIn('alpha.member1'),
    signedIn('alpha.member2'),
  ]);

beforeEach(async () => {
  vi.restoreAllMocks();
  at(thursday);
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

it('lets a member write up to three goals per season, handles retries, edits, deletes and validation', async () => {
  const [, , alma] = await fourOfAlpha();
  const g1 = crypto.randomUUID();
  const g2 = crypto.randomUUID();
  const g3 = crypto.randomUUID();

  // Bad input is rejected with 400.
  for (const bad of [{ id: g1, title: '' }, { id: 'bad', title: 'Valid' }, {}]) {
    expect((await alma.create(bad)).status).toBe(400);
  }

  // First goal created (defaults to private) with server-generated id and idempotent retry succeeds.
  const first = { id: g1, title: 'Lead a workshop', note: 'Build speaking skills.' };
  const firstRes = await alma.create(first);
  expect(firstRes.status).toBe(200);
  const firstCreated = goalsSchema.parse(await firstRes.json()).goals[0];
  expect(firstCreated).toBeTruthy();
  expect(firstCreated?.id).not.toBe(g1);
  expect((await alma.create(first)).status).toBe(200);
  // Same client id with different words returns 409 changed.
  const changed = await alma.create({ ...first, title: 'Different title' });
  expect([changed.status, await changed.json()]).toEqual([409, { refused: 'changed' }]);

  at(Date.parse(thursday) + 1_000);
  expect((await alma.create({ id: g2, title: 'Write two playbooks' })).status).toBe(200);
  at(Date.parse(thursday) + 2_000);
  expect((await alma.create({ id: g3, title: 'Grow partner list' })).status).toBe(200);

  // Fourth goal in the same season is refused with 409 limit.
  const fourth = await alma.create({ id: crypto.randomUUID(), title: 'One too many' });
  expect([fourth.status, await fourth.json()]).toEqual([409, { refused: 'limit' }]);

  const loaded = await alma.goals();
  expect(loaded.memberId).toBe(idOf('member1'));
  expect(loaded.season).toBeNull();
  expect(loaded.goals.map(({ title, sharedWithLeads }) => [title, sharedWithLeads])).toEqual([
    ['Lead a workshop', false],
    ['Write two playbooks', false],
    ['Grow partner list', false],
  ]);
  const [serverG1, serverG2] = loaded.goals.map((g) => g.id);
  if (!serverG1 || !serverG2) throw new Error('Expected created goal IDs');

  // Empty PATCH is 400; valid PATCH updates title/note.
  expect((await alma.update(serverG1, {})).status).toBe(400);
  expect(
    (await alma.update(serverG1, { title: 'Lead two workshops', note: 'Updated.' })).status,
  ).toBe(200);
  expect((await alma.goals()).goals[0]).toMatchObject({
    id: serverG1,
    title: 'Lead two workshops',
    note: 'Updated.',
  });

  // Deleting frees a slot for a third goal.
  expect((await alma.remove(serverG2)).status).toBe(200);
  expect((await alma.create({ id: crypto.randomUUID(), title: 'Third replacement' })).status).toBe(
    200,
  );
  expect((await alma.goals()).goals).toHaveLength(3);
});

it('scopes goals to the active season when one runs', async () => {
  const [asta, , alma] = await fourOfAlpha();
  // Before any season runs: create one unscoped goal.
  expect((await alma.create({ id: crypto.randomUUID(), title: 'Pre-season goal' })).status).toBe(
    200,
  );
  expect((await alma.goals()).goals.map((g) => g.title)).toEqual(['Pre-season goal']);

  // Lead starts an active season covering today (2037-03-26).
  const started = await asta.send('/rank/seasons', {
    id: crypto.randomUUID(),
    name: 'Spring 2037',
    first: '2037-03-26',
    last: '2037-04-30',
  });
  expect(started.status).toBe(200);

  // Inside the active season, the member has a fresh 3-goal budget and sees the season metadata.
  const inSeason = await alma.goals();
  expect(inSeason.season).toMatchObject({ name: 'Spring 2037', firstDay: '2037-03-26' });
  expect(inSeason.goals).toEqual([]);
  expect((await alma.create({ id: crypto.randomUUID(), title: 'Spring goal' })).status).toBe(200);
  expect((await alma.goals()).goals.map((g) => g.title)).toEqual(['Spring goal']);
});

it('keeps goals private by default and exposes shared goals only to active chapter leads', async () => {
  const [asta, aksel, alma, otherMember] = await fourOfAlpha();
  expect(
    (
      await alma.create({
        id: crypto.randomUUID(),
        title: 'Private career prep',
        sharedWithLeads: false,
      })
    ).status,
  ).toBe(200);
  const sharedRes = await alma.create({
    id: crypto.randomUUID(),
    title: 'Coordinate autumn meetup',
    sharedWithLeads: true,
  });
  expect(sharedRes.status).toBe(200);
  const sharedId = goalsSchema
    .parse(await sharedRes.json())
    .goals.find((g) => g.title === 'Coordinate autumn meetup')?.id;
  if (!sharedId) throw new Error('Expected shared goal id');

  // Lead sees only the shared goal; never the private goal.
  const leadView = await asta.goals();
  expect(leadView.sharedGoals.map((g) => [g.member.id, g.title])).toEqual([
    [idOf('member1'), 'Coordinate autumn meetup'],
  ]);

  // Coordinator and another member see neither goal.
  for (const reader of [aksel, otherMember]) {
    expect((await reader.goals()).sharedGoals).toEqual([]);
  }

  // Nobody else — not even a lead — can edit, delete, or link tasks to Alma's goal.
  for (const outsider of [asta, aksel, otherMember]) {
    expect((await outsider.update(sharedId, { title: 'Hijacked' })).status).toBe(404);
    expect((await outsider.remove(sharedId)).status).toBe(404);
    expect((await outsider.link(sharedId, 'demo-alpha-task-1')).status).toBe(404);
  }

  // Alma toggles sharing off: lead no longer sees it.
  expect((await alma.update(sharedId, { sharedWithLeads: false })).status).toBe(200);
  expect((await asta.goals()).sharedGoals).toEqual([]);

  // Share again, then pause Alma: paused member's shared goals are hidden from leads.
  expect((await alma.update(sharedId, { sharedWithLeads: true })).status).toBe(200);
  expect((await asta.goals()).sharedGoals).toHaveLength(1);
  expect(
    (await asta.send(`/people/${idOf('member1')}`, { status: 'paused' }, 'PATCH')).status,
  ).toBe(200);
  expect((await asta.goals()).sharedGoals).toEqual([]);

  // Removing Alma permanently deletes her goals.
  expect(
    (await asta.send(`/people/${idOf('member1')}`, { status: 'removed' }, 'PATCH')).status,
  ).toBe(200);
  expect((await asta.goals()).sharedGoals).toEqual([]);
});

it('prevents a private-vs-deleted goal UUID oracle by scoping idempotency keys per member (Epic 9 M1)', async () => {
  const [asta, , alma] = await fourOfAlpha();
  const almaClientId = crypto.randomUUID();
  expect(
    (
      await alma.create({
        id: almaClientId,
        title: 'Run spring career panel',
        sharedWithLeads: true,
      })
    ).status,
  ).toBe(200);

  // Lead learns the shared goal's server ID from GET /goals.
  const learnedId = (await asta.goals()).sharedGoals[0]?.id;
  if (!learnedId) throw new Error('Expected lead to see shared goal');
  expect(learnedId).not.toBe(almaClientId);

  // Lead fills all 3 of her own goal slots.
  for (let i = 1; i <= 3; i += 1) {
    expect((await asta.create({ id: crypto.randomUUID(), title: `Lead goal ${i}` })).status).toBe(
      200,
    );
  }

  // Case 1: Alma makes the goal private (stops sharing). Lead probes with both learnedId and almaClientId -> always 409 limit (never changed).
  expect((await alma.update(learnedId, { sharedWithLeads: false })).status).toBe(200);
  for (const probeId of [learnedId, almaClientId]) {
    const probe = await asta.create({ id: probeId, title: 'Probe while private' });
    expect([probe.status, await probe.json()]).toEqual([409, { refused: 'limit' }]);
  }

  // Case 2: Alma deletes the goal. Lead probes again -> identical 409 limit response (zero oracle).
  expect((await alma.remove(learnedId)).status).toBe(200);
  for (const probeId of [learnedId, almaClientId]) {
    const probe = await asta.create({ id: probeId, title: 'Probe after delete' });
    expect([probe.status, await probe.json()]).toEqual([409, { refused: 'limit' }]);
  }

  // Two different members can also reuse the exact same clientId independently without collision.
  const sharedClientId = crypto.randomUUID();
  const almaGoal = await alma.create({ id: sharedClientId, title: 'Alma independent goal' });
  expect(almaGoal.status).toBe(200);
  const [, , , anton] = await fourOfAlpha();
  const antonGoal = await anton.create({ id: sharedClientId, title: 'Anton independent goal' });
  expect(antonGoal.status).toBe(200);
  const almaId = goalsSchema.parse(await almaGoal.json()).goals[0]?.id;
  const antonId = goalsSchema.parse(await antonGoal.json()).goals[0]?.id;
  expect(almaId).toBeTruthy();
  expect(antonId).toBeTruthy();
  expect(almaId).not.toBe(antonId);
});

it('links and unlinks on-board tasks under a goal, rejects drafts, and enforces X-Expected-Member', async () => {
  const [asta, , alma] = await fourOfAlpha();
  const created = await alma.create({
    id: crypto.randomUUID(),
    title: 'Ship event prep',
    sharedWithLeads: true,
  });
  expect(created.status).toBe(200);
  const goalId = goalsSchema.parse(await created.json()).goals[0]?.id;
  if (!goalId) throw new Error('Expected created goal id');

  // Draft task is off-board and cannot be linked.
  const draft = await asta.send('/tasks', {
    title: 'Secret draft',
    why: '',
    done: '',
    size: 'small',
    state: 'draft',
    teamId: null,
    due: null,
    playbookId: null,
  });
  expect(draft.status).toBe(201);
  const draftId = (await draft.json<{ id: string }>()).id;
  expect((await alma.link(goalId, draftId)).status).toBe(404);
  expect((await alma.link(goalId, 'no-such-task')).status).toBe(404);

  // Linking an on-board task succeeds and is idempotent.
  expect((await alma.link(goalId, 'demo-alpha-task-1')).status).toBe(200);
  expect((await alma.link(goalId, 'demo-alpha-task-1')).status).toBe(200);
  const afterLink = await alma.goals();
  expect(afterLink.goals[0]?.tasks.map((t) => t.id)).toEqual(['demo-alpha-task-1']);
  // Lead also sees linked tasks on shared goals.
  expect((await asta.goals()).sharedGoals[0]?.tasks.map((t) => t.id)).toEqual([
    'demo-alpha-task-1',
  ]);

  // Unlinking removes it.
  expect((await alma.unlink(goalId, 'demo-alpha-task-1')).status).toBe(200);
  expect((await alma.goals()).goals[0]?.tasks).toEqual([]);

  // Wrong X-Expected-Member returns 412 on reads and writes.
  const wrong = { 'X-Expected-Member': idOf('lead') };
  expect((await alma.read(wrong)).response.status).toBe(412);
  expect((await alma.create({ id: crypto.randomUUID(), title: 'Wrong tab' }, wrong)).status).toBe(
    412,
  );
  expect((await alma.update(goalId, { sharedWithLeads: false }, wrong)).status).toBe(412);
  expect((await alma.link(goalId, 'demo-alpha-task-1', wrong)).status).toBe(412);
  expect((await alma.unlink(goalId, 'demo-alpha-task-1', wrong)).status).toBe(412);
  expect((await alma.remove(goalId, wrong)).status).toBe(412);
});
