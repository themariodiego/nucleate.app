import { env } from 'cloudflare:workers';
import { ownFeedbackListSchema, type NewFeedback } from '@nucleate/shared/feedback';
import { beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const thursday = '2037-03-26T12:00:00Z';
const seed = { Authorization: 'Bearer ' + env.SEED_TOKEN };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
const at = (moment: string | number) => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(moment));
};

const sample = (overrides: Partial<NewFeedback> = {}): NewFeedback => ({
  clientId: crypto.randomUUID(),
  kind: 'idea',
  body: 'Add a shortcut to open Focus quickly.',
  page: '/alpha/board',
  appVersion: '0.1.0',
  shareNameWithMaintainers: false,
  ...overrides,
});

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
  const send = (
    path: string,
    body: unknown = {},
    method = 'POST',
    extra?: Record<string, string>,
  ) =>
    ask('/api/c/alpha' + path, {
      method,
      headers: { ...headers, ...extra },
      body: JSON.stringify(body),
    });
  const read = async (extra?: Record<string, string>) => {
    const res = await ask('/api/c/alpha/feedback', { headers: { ...headers, ...extra } });
    return {
      status: res.status,
      data: res.ok ? ownFeedbackListSchema.parse(await res.json()) : undefined,
    };
  };
  return {
    headers,
    send,
    read,
    submit: (asked: unknown, extra?: Record<string, string>) =>
      send('/feedback', asked, 'POST', extra),
  };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  at(thursday);
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

it('lets any active role send problem, idea or praise, deduplicates per member, and rejects bad inputs', async () => {
  const [lead, coord, member] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.coordinator'),
    signedIn('alpha.member1'),
  ]);
  const idea = sample({ kind: 'idea', body: 'Add a keyboard shortcut.', page: '/alpha/board' });
  expect((await member.submit(idea)).status).toBe(200);
  // Idempotent retry by the same member with the same fields creates no duplicate.
  expect((await member.submit(idea)).status).toBe(200);
  // Reusing the same clientId with changed fields is refused (409 changed).
  const changed = await member.submit({ ...idea, body: 'Different words.' });
  expect([changed.status, await changed.json()]).toEqual([409, { refused: 'changed' }]);

  // Another member using the exact same clientId gets their own independent row (no UUID oracle).
  const otherSameClient = await lead.submit(idea);
  expect(otherSameClient.status).toBe(200);

  // Coordinator can send praise, lead can send problem.
  at('2037-03-26T12:01:00Z');
  expect(
    (await coord.submit(sample({ kind: 'praise', body: 'Clean design!', page: '/alpha/events' })))
      .status,
  ).toBe(200);
  expect(
    (await lead.submit(sample({ kind: 'problem', body: 'Filter reset bug.', page: '/alpha/rank' })))
      .status,
  ).toBe(200);

  // Invalid inputs are refused with 400.
  for (const bad of [
    { ...sample(), clientId: 'not-a-uuid' },
    { ...sample(), kind: 'other' },
    { ...sample(), body: '   ' },
    { ...sample(), page: 'https://evil.example' },
    { ...sample(), page: '//evil.example/x' },
    { ...sample(), appVersion: '' },
    { ...sample(), status: 'done' },
  ]) {
    expect((await member.submit(bad)).status).toBe(400);
  }

  // Member sees only their own single item (no duplicate from retry, no lead/coordinator items).
  const memberList = await member.read();
  expect(memberList.status).toBe(200);
  expect(memberList.data?.items).toHaveLength(1);
  expect(memberList.data?.items[0]).toMatchObject({
    kind: 'idea',
    body: 'Add a keyboard shortcut.',
    page: '/alpha/board',
    appVersion: '0.1.0',
    status: 'new',
    reply: null,
    repliedAt: null,
    shareNameWithMaintainers: false,
  });
});

it('keeps own feedback strictly private per sender and orders newest first', async () => {
  const [alma, aksel, lead] = await Promise.all([
    signedIn('alpha.member1'),
    signedIn('alpha.member2'),
    signedIn('alpha.lead'),
  ]);
  const first = sample({ kind: 'problem', body: 'First report', page: '/alpha/home' });
  expect((await alma.submit(first)).status).toBe(200);
  at('2037-03-26T12:05:00Z');
  const second = sample({
    kind: 'praise',
    body: 'Second note',
    page: '/alpha/growth',
    shareNameWithMaintainers: true,
  });
  expect((await alma.submit(second)).status).toBe(200);

  const almaItems = (await alma.read()).data?.items ?? [];
  expect(
    almaItems.map(({ body, kind, page, status, shareNameWithMaintainers }) => [
      body,
      kind,
      page,
      status,
      shareNameWithMaintainers,
    ]),
  ).toEqual([
    ['Second note', 'praise', '/alpha/growth', 'new', true],
    ['First report', 'problem', '/alpha/home', 'new', false],
  ]);

  // Neither another member nor a lead sees Alma's feedback on the sender endpoint (lead inbox is NA-65).
  expect((await aksel.read()).data?.items).toEqual([]);
  expect((await lead.read()).data?.items).toEqual([]);
});

it('enforces X-Expected-Member, rejects signed-out/cross-chapter callers, and cleans up on removal', async () => {
  const [lead, alma, betaLead] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.member1'),
    signedIn('beta.lead'),
  ]);
  expect((await alma.submit(sample({ body: 'Alma feedback' }))).status).toBe(200);

  // Wrong expected member gets 412 on read and write.
  expect((await alma.read({ 'X-Expected-Member': idOf('member2') })).status).toBe(412);
  expect((await alma.submit(sample(), { 'X-Expected-Member': idOf('member2') })).status).toBe(412);

  // Signed-out caller gets 401; Beta member at Alpha's address gets 404.
  expect((await ask('/api/c/alpha/feedback')).status).toBe(401);
  expect((await ask('/api/c/alpha/feedback', { headers: betaLead.headers })).status).toBe(404);
  expect(
    (
      await ask('/api/c/alpha/feedback', {
        method: 'POST',
        headers: betaLead.headers,
        body: JSON.stringify(sample()),
      })
    ).status,
  ).toBe(404);

  // Removing Alma deletes her feedback rows cleanly and blocks further access.
  expect(
    (await lead.send(`/people/${idOf('member1')}`, { status: 'removed' }, 'PATCH')).status,
  ).toBe(200);
  expect((await alma.read()).status).toBe(404);
});
