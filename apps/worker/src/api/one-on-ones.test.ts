import { tasksSchema } from '@nucleate/shared';
import { oneOnOneDetailSchema, oneOnOneListSchema } from '@nucleate/shared/one-on-ones';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
const [astaId, akselId, almaId, boId] = [
  idOf('lead'),
  idOf('coordinator'),
  idOf('member1'),
  idOf('member2'),
];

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
      body: method === 'GET' || method === 'DELETE' ? null : JSON.stringify(body ?? {}),
    });
  return {
    send,
    list: async (extra?: Record<string, string>) =>
      oneOnOneListSchema.parse(await (await send('/one-on-ones', undefined, 'GET', extra)).json()),
    detail: async (id: string) =>
      oneOnOneDetailSchema.parse(await (await send(`/one-on-ones/${id}`, undefined, 'GET')).json()),
  };
}

beforeEach(async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2027-02-10T10:00:00Z'));
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

it('lets a lead and a member plan a 1:1, edit date/agenda/notes, and share everything', async () => {
  const [asta, alma] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  const id = crypto.randomUUID();
  const created = await asta.send('/one-on-ones', {
    id,
    partnerId: almaId,
    date: '2027-02-18',
    agenda: 'Review Q1 growth goals',
  });
  expect(created.status).toBe(200);
  const detail = oneOnOneDetailSchema.parse(await created.json());
  expect(detail.oneOnOne.lead.id).toBe(astaId);
  expect(detail.oneOnOne.member.id).toBe(almaId);
  expect(detail.oneOnOne.agenda).toBe('Review Q1 growth goals');

  // Exact retry under the same UUID is idempotent; different payload with same UUID is 409 changed.
  const retry = await asta.send('/one-on-ones', {
    id,
    partnerId: almaId,
    date: '2027-02-18',
    agenda: 'Review Q1 growth goals',
  });
  expect(retry.status).toBe(200);
  const conflict = await asta.send('/one-on-ones', {
    id,
    partnerId: almaId,
    date: '2027-02-19',
    agenda: 'Different agenda',
  });
  expect(conflict.status).toBe(409);

  // Member sees it in their list, edits date/agenda, and writes shared notes.
  const almasList = await alma.list();
  expect(almasList.oneOnOnes.map((row) => row.id)).toEqual([id]);
  expect(almasList.partners.map((p) => p.id)).toEqual([astaId]);

  const updated = await alma.send(
    `/one-on-ones/${id}`,
    { date: '2027-02-20', agenda: 'Updated agenda by member', notes: 'Shared note line 1' },
    'PATCH',
  );
  expect(updated.status).toBe(200);

  // Lead reads the exact shared date, agenda and notes.
  const readByLead = await asta.detail(id);
  expect(readByLead.oneOnOne.date).toBe('2027-02-20');
  expect(readByLead.oneOnOne.agenda).toBe('Updated agenda by member');
  expect(readByLead.oneOnOne.notes).toBe('Shared note line 1');
});

it('lets a member plan a 1:1 with a lead, but refuses pairing two non-leads or oneself', async () => {
  const [alma] = [await signedIn('alpha.member1')];
  const same = await alma.send('/one-on-ones', {
    id: crypto.randomUUID(),
    partnerId: almaId,
    date: '2027-02-18',
    agenda: '',
  });
  expect(same.status).toBe(409);
  expect(await same.json()).toEqual({ refused: 'samePerson' });

  const twoMembers = await alma.send('/one-on-ones', {
    id: crypto.randomUUID(),
    partnerId: boId,
    date: '2027-02-18',
    agenda: '',
  });
  expect(twoMembers.status).toBe(409);
  expect(await twoMembers.json()).toEqual({ refused: 'notLead' });

  const withLead = await alma.send('/one-on-ones', {
    id: crypto.randomUUID(),
    partnerId: astaId,
    date: '2027-02-22',
    agenda: 'Member-initiated check-in',
  });
  expect(withLead.status).toBe(200);
  const parsed = oneOnOneDetailSchema.parse(await withLead.json());
  expect(parsed.oneOnOne.lead.id).toBe(astaId);
  expect(parsed.oneOnOne.member.id).toBe(almaId);
});

it('hides every 1:1 from everyone else — including other leads — with 404 on every route', async () => {
  const [asta, aksel, bo] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.coordinator'),
    await signedIn('alpha.member2'),
  ];
  // Promote Aksel to lead so the chapter has a second lead who is NOT in Asta & Alma's 1:1.
  const promoted = await asta.send(`/people/${akselId}`, { role: 'lead' }, 'PATCH');
  expect(promoted.status).toBe(200);

  const id = crypto.randomUUID();
  const itemId = crypto.randomUUID();
  expect(
    (
      await asta.send('/one-on-ones', {
        id,
        partnerId: almaId,
        date: '2027-02-18',
        agenda: 'Private agenda',
      })
    ).status,
  ).toBe(200);
  expect(
    (await asta.send(`/one-on-ones/${id}/action-items`, { id: itemId, text: 'Private item' }))
      .status,
  ).toBe(200);

  // Neither the second lead (Aksel) nor another member (Bo) sees it in their list or can touch it.
  for (const outsider of [aksel, bo]) {
    expect((await outsider.list()).oneOnOnes).toEqual([]);
    expect((await outsider.send(`/one-on-ones/${id}`, undefined, 'GET')).status).toBe(404);
    expect((await outsider.send(`/one-on-ones/${id}`, { notes: 'Snooped' }, 'PATCH')).status).toBe(
      404,
    );
    expect(
      (
        await outsider.send(`/one-on-ones/${id}/action-items`, {
          id: crypto.randomUUID(),
          text: 'Injected',
        })
      ).status,
    ).toBe(404);
    expect(
      (await outsider.send(`/one-on-ones/${id}/action-items/${itemId}`, undefined, 'DELETE'))
        .status,
    ).toBe(404);
    expect(
      (
        await outsider.send(`/one-on-ones/${id}/action-items/${itemId}/task`, {
          requestId: crypto.randomUUID(),
          title: 'Stolen',
          why: 'x',
          done: 'y',
          size: 'small',
          due: null,
          assigneeId: null,
        })
      ).status,
    ).toBe(404);
  }
});

it('turns an action item into a real chapter task, prevents duplicates, and respects member suggestion rules', async () => {
  const [asta, alma] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  const id = crypto.randomUUID();
  const item1 = crypto.randomUUID();
  const item2 = crypto.randomUUID();
  expect(
    (await asta.send('/one-on-ones', { id, partnerId: almaId, date: '2027-02-18', agenda: '' }))
      .status,
  ).toBe(200);
  expect(
    (await asta.send(`/one-on-ones/${id}/action-items`, { id: item1, text: 'Draft invite email' }))
      .status,
  ).toBe(200);
  expect(
    (await alma.send(`/one-on-ones/${id}/action-items`, { id: item2, text: 'Propose lab visit' }))
      .status,
  ).toBe(200);

  // Lead cannot publish without why + done (Principle 1).
  const missingDone = await asta.send(`/one-on-ones/${id}/action-items/${item1}/task`, {
    requestId: crypto.randomUUID(),
    title: 'Draft invite email',
    why: 'Needed soon',
    done: '',
    size: 'medium',
    due: null,
    assigneeId: almaId,
  });
  expect(missingDone.status).toBe(409);
  expect(await missingDone.json()).toEqual({ refused: 'neededToPublish' });

  // Lead creates and assigns a real task; idempotent retry succeeds, second requestId gets 409 alreadyTask.
  const reqId = crypto.randomUUID();
  const payload = {
    requestId: reqId,
    title: 'Draft invite email',
    why: 'Speakers need two weeks notice.',
    done: 'Sent to three speakers.',
    size: 'medium',
    due: '2027-03-01',
    assigneeId: almaId,
  };
  const turned = await asta.send(`/one-on-ones/${id}/action-items/${item1}/task`, payload);
  expect(turned.status).toBe(200);
  const afterTurn = oneOnOneDetailSchema.parse(await turned.json());
  const linked = afterTurn.oneOnOne.actionItems.find((i) => i.id === item1)?.task;
  expect(linked).toMatchObject({ title: 'Draft invite email', state: 'in progress' });

  expect((await asta.send(`/one-on-ones/${id}/action-items/${item1}/task`, payload)).status).toBe(
    200,
  );
  const dup = await asta.send(`/one-on-ones/${id}/action-items/${item1}/task`, {
    ...payload,
    requestId: crypto.randomUUID(),
  });
  expect(dup.status).toBe(409);
  expect(await dup.json()).toEqual({ refused: 'alreadyTask' });

  // Member turns item2 into a suggested task (cannot assign).
  const memberTurn = await alma.send(`/one-on-ones/${id}/action-items/${item2}/task`, {
    requestId: crypto.randomUUID(),
    title: 'Propose lab visit',
    why: '',
    done: '',
    size: 'small',
    due: null,
    assigneeId: null,
  });
  expect(memberTurn.status).toBe(200);
  const afterMemberTurn = oneOnOneDetailSchema.parse(await memberTurn.json());
  expect(afterMemberTurn.oneOnOne.actionItems.find((i) => i.id === item2)?.task?.state).toBe(
    'suggested',
  );

  // Verify the published task exists on the real board held by Alma.
  const board = tasksSchema.parse(await (await asta.send('/tasks', undefined, 'GET')).json());
  const boardTask = board.tasks.find((t) => t.id === linked?.id);
  expect(boardTask?.holder?.id).toBe(almaId);
  expect(boardTask?.state).toBe('in progress');
});

it('enforces X-Expected-Member (412) and cleans up 1:1s when a member is removed', async () => {
  const [asta] = [await signedIn('alpha.lead')];
  const wrongMember = await asta.send('/one-on-ones', undefined, 'GET', {
    'X-Expected-Member': almaId,
  });
  expect(wrongMember.status).toBe(412);

  const id = crypto.randomUUID();
  expect(
    (await asta.send('/one-on-ones', { id, partnerId: almaId, date: '2027-02-18', agenda: 'Keep' }))
      .status,
  ).toBe(200);
  expect((await asta.send(`/people/${almaId}`, { status: 'removed' }, 'PATCH')).status).toBe(200);
  expect((await asta.list()).oneOnOnes).toEqual([]);
  expect((await asta.send(`/one-on-ones/${id}`, undefined, 'GET')).status).toBe(404);
});
