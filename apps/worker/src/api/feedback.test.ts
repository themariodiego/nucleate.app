import { runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { ownFeedbackListSchema, type NewFeedback } from '@nucleate/shared/feedback';
import { beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const thursday = '2037-03-26T12:00:00Z';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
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

it('lets leads list chapter feedback newest first and mark status with reply, refusing non-leads and bad inputs', async () => {
  const [lead, coord, alma] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.coordinator'),
    signedIn('alpha.member1'),
  ]);
  expect((await alma.submit(sample({ kind: 'problem', body: 'Older bug' }))).status).toBe(200);
  at('2037-03-26T12:05:00Z');
  expect((await coord.submit(sample({ kind: 'idea', body: 'Newer idea' }))).status).toBe(200);

  // Non-leads are refused with 403 on inbox read, update, and pass.
  expect((await ask('/api/c/alpha/feedback/inbox', { headers: alma.headers })).status).toBe(403);
  expect((await ask('/api/c/alpha/feedback/inbox', { headers: coord.headers })).status).toBe(403);

  const inboxRes = await ask('/api/c/alpha/feedback/inbox', { headers: lead.headers });
  expect(inboxRes.status).toBe(200);
  const inbox = await inboxRes.json<{
    items: {
      id: string;
      body: string;
      senderName: string | null;
      status: string;
      reply: string | null;
    }[];
  }>();
  expect(inbox.items.map(({ body, senderName, status }) => [body, senderName, status])).toEqual([
    ['Newer idea', 'Aksel Example', 'new'],
    ['Older bug', 'Alma Example', 'new'],
  ]);
  const [newer, older] = inbox.items;
  if (!newer || !older) throw new Error('Expected two feedback items.');

  // Non-leads get 403 on PATCH and POST pass.
  expect(
    (await alma.send(`/feedback/${older.id}`, { status: 'planned', reply: null }, 'PATCH')).status,
  ).toBe(403);
  expect(
    (await coord.send(`/feedback/${older.id}`, { status: 'planned', reply: null }, 'PATCH')).status,
  ).toBe(403);
  expect((await alma.send(`/feedback/${older.id}/pass`, {}, 'POST')).status).toBe(403);
  expect((await coord.send(`/feedback/${older.id}/pass`, {}, 'POST')).status).toBe(403);

  // Unknown item -> 404; expected member mismatch -> 412; invalid bodies -> 400.
  expect(
    (await lead.send('/feedback/missing-id', { status: 'planned', reply: null }, 'PATCH')).status,
  ).toBe(404);
  expect((await lead.send('/feedback/missing-id/pass', {}, 'POST')).status).toBe(404);
  expect(
    (
      await ask('/api/c/alpha/feedback/inbox', {
        headers: { ...lead.headers, 'X-Expected-Member': idOf('member1') },
      })
    ).status,
  ).toBe(412);
  expect(
    (
      await lead.send(`/feedback/${older.id}`, { status: 'planned', reply: null }, 'PATCH', {
        'X-Expected-Member': idOf('member1'),
      })
    ).status,
  ).toBe(412);
  expect(
    (await lead.send(`/feedback/${older.id}`, { status: 'bogus', reply: null }, 'PATCH')).status,
  ).toBe(400);
  expect(
    (
      await lead.send(
        `/feedback/${older.id}`,
        { status: 'planned', reply: 'x'.repeat(2001) },
        'PATCH',
      )
    ).status,
  ).toBe(400);
  expect(
    (
      await lead.send(
        `/feedback/${older.id}`,
        { status: 'planned', reply: null, extra: 1 },
        'PATCH',
      )
    ).status,
  ).toBe(400);
  expect((await lead.send(`/feedback/${older.id}/pass`, { extra: 1 }, 'POST')).status).toBe(400);
  expect((await lead.send(`/feedback/${older.id}/pass`, [], 'POST')).status).toBe(400);

  // Lead marks items through planned, done, not_now, and back to new with replies.
  at('2037-03-26T12:10:00Z');
  const planned = await lead.send(
    `/feedback/${older.id}`,
    { status: 'planned', reply: 'Fixing next week.' },
    'PATCH',
  );
  expect(planned.status).toBe(200);
  const done = await lead.send(
    `/feedback/${newer.id}`,
    { status: 'done', reply: 'Shipped!' },
    'PATCH',
  );
  expect(done.status).toBe(200);
  const notNow = await lead.send(
    `/feedback/${newer.id}`,
    { status: 'not_now', reply: 'Reverted for now.' },
    'PATCH',
  );
  expect(notNow.status).toBe(200);
  const backToNew = await lead.send(
    `/feedback/${newer.id}`,
    { status: 'new', reply: null },
    'PATCH',
  );
  expect(backToNew.status).toBe(200);
  const finalInbox = await backToNew.json<{
    items: { id: string; status: string; reply: string | null; repliedByName: string | null }[];
  }>();
  expect(finalInbox.items.find((i) => i.id === older.id)).toMatchObject({
    status: 'planned',
    reply: 'Fixing next week.',
    repliedByName: 'Asta Example',
  });
  expect(finalInbox.items.find((i) => i.id === newer.id)).toMatchObject({
    status: 'new',
    reply: null,
    repliedByName: null,
  });
});

it('notifies the sender only when status changes, supports opening/marking read, and handles self-authored feedback', async () => {
  const [lead, alma] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1')]);
  expect(
    (await alma.submit(sample({ kind: 'idea', body: 'Keyboard shortcut for Focus.' }))).status,
  ).toBe(200);
  const almaItem = (await alma.read()).data?.items[0];
  if (!almaItem) throw new Error('Expected Alma feedback item.');

  // Reply-only save (status stays 'new') creates NO notification.
  expect(
    (
      await lead.send(
        `/feedback/${almaItem.id}`,
        { status: 'new', reply: 'Thanks, reviewing this.' },
        'PATCH',
      )
    ).status,
  ).toBe(200);
  const countAfterReplyOnly = await (
    await ask('/api/c/alpha/notifications/count', { headers: alma.headers })
  ).json<{ count: number }>();
  expect(countAfterReplyOnly.count).toBe(0);

  // Changing status to 'planned' creates an unread notification for Alma.
  at('2037-03-26T12:15:00Z');
  expect(
    (
      await lead.send(
        `/feedback/${almaItem.id}`,
        { status: 'planned', reply: 'Scheduled for sprint 2.' },
        'PATCH',
      )
    ).status,
  ).toBe(200);
  const countAfterStatus = await (
    await ask('/api/c/alpha/notifications/count', { headers: alma.headers })
  ).json<{ count: number }>();
  expect(countAfterStatus.count).toBe(1);

  const noticesRes = await ask('/api/c/alpha/notifications?unread=1', { headers: alma.headers });
  expect(noticesRes.status).toBe(200);
  const notices = await noticesRes.json<{
    notifications: {
      id: string;
      kind: string;
      by: string;
      status: string;
      subject: { kind: string; id: string; title: string };
    }[];
  }>();
  expect(notices.notifications).toHaveLength(1);
  const notice = notices.notifications[0];
  if (!notice) throw new Error('Expected one notification.');
  expect(notice).toMatchObject({
    kind: 'feedback-status',
    by: 'Asta Example',
    status: 'planned',
    subject: { kind: 'feedback', id: almaItem.id, title: 'Keyboard shortcut for Focus' },
  });

  // Opening the notification marks it read and resolves to the feedback destination.
  const opened = await alma.send(
    `/notifications/${encodeURIComponent(notice.id)}/read`,
    { expectedMember: idOf('member1') },
    'POST',
  );
  expect(opened.status).toBe(200);
  expect(await opened.json()).toEqual({ subject: { kind: 'feedback', id: almaItem.id } });
  const countAfterRead = await (
    await ask('/api/c/alpha/notifications/count', { headers: alma.headers })
  ).json<{ count: number }>();
  expect(countAfterRead.count).toBe(0);

  // Self-authored lead feedback with a dot-only line keeps a non-empty snippet on notification.
  expect((await lead.submit(sample({ kind: 'problem', body: '...' }))).status).toBe(200);
  const leadItem = (await lead.read()).data?.items[0];
  if (!leadItem) throw new Error('Expected lead feedback item.');
  expect(
    (await lead.send(`/feedback/${leadItem.id}`, { status: 'done', reply: 'Fixed.' }, 'PATCH'))
      .status,
  ).toBe(200);
  const leadNotices = await (
    await ask('/api/c/alpha/notifications?unread=1', { headers: lead.headers })
  ).json<{ notifications: { subject: { title: string } }[] }>();
  expect(leadNotices.notifications).toHaveLength(1);
  expect(leadNotices.notifications[0]?.subject.title).toBe('...');
});

it('passes feedback to maintainers idempotently, omitting sender identity unless agreed', async () => {
  await env.DIRECTORY.exec('DELETE FROM outbox');
  const [lead, alma, aksel] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.member1'),
    signedIn('alpha.member2'),
  ]);
  expect(
    (
      await alma.submit(
        sample({
          kind: 'problem',
          body: 'Anonymous safari crash',
          page: '/alpha/events',
          shareNameWithMaintainers: false,
        }),
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await aksel.submit(
        sample({
          kind: 'idea',
          body: 'Attributed board shortcut',
          page: '/alpha/board',
          shareNameWithMaintainers: true,
        }),
      )
    ).status,
  ).toBe(200);
  const almaItem = (await alma.read()).data?.items[0];
  const akselItem = (await aksel.read()).data?.items[0];
  if (!almaItem || !akselItem) throw new Error('Expected submitted items.');

  // Pass anonymous item once, then pass again (idempotent).
  at('2037-03-26T12:20:00Z');
  const firstPass = await lead.send(`/feedback/${almaItem.id}/pass`, {}, 'POST');
  expect(firstPass.status).toBe(200);
  const firstList = await firstPass.json<{
    items: { id: string; passedToMaintainersAt: string | null }[];
  }>();
  const firstStamp = firstList.items.find((i) => i.id === almaItem.id)?.passedToMaintainersAt;
  expect(firstStamp).toBe('2037-03-26T12:20:00.000Z');

  at('2037-03-26T12:25:00Z');
  const secondPass = await lead.send(`/feedback/${almaItem.id}/pass`, {}, 'POST');
  expect(secondPass.status).toBe(200);
  const secondList = await secondPass.json<{
    items: { id: string; passedToMaintainersAt: string | null }[];
  }>();
  expect(secondList.items.find((i) => i.id === almaItem.id)?.passedToMaintainersAt).toBe(
    firstStamp,
  );

  // Pass opted-in item.
  const optedPass = await lead.send(`/feedback/${akselItem.id}/pass`, {}, 'POST');
  expect(optedPass.status).toBe(200);

  // Inspect outbox rows directly: exactly 2 maintainer handoff emails (no duplicate from double pass).
  const outboxRows = (
    await env.DIRECTORY.prepare(
      'SELECT id, "to", link, message FROM outbox ORDER BY created_at',
    ).all<{ id: string; to: string; link: string; message: string }>()
  ).results;
  expect(outboxRows).toHaveLength(2);

  const anonRow = outboxRows.find((r) => r.id === `maintainer-feedback:${almaItem.id}`);
  const namedRow = outboxRows.find((r) => r.id === `maintainer-feedback:${akselItem.id}`);
  if (!anonRow || !namedRow) throw new Error('Expected both maintainer outbox rows.');

  // Anonymous handoff MUST NOT leak sender name, email, or memberId anywhere.
  const anonPayload = JSON.stringify(anonRow);
  expect(anonRow.to).toBe('maintainers@nucleate.test');
  expect(anonPayload).toContain('Anonymous safari crash');
  expect(anonPayload).toContain('/alpha/events');
  expect(anonPayload).toContain('0.1.0');
  expect(anonPayload).toContain('Anonymous (name not shared)');
  expect(anonPayload).not.toContain('Alma');
  expect(anonPayload).not.toContain('alpha.member1@nucleate.test');
  expect(anonPayload).not.toContain(idOf('member1'));

  // Opted-in handoff includes sender's display name, still omitting email and memberId.
  const namedPayload = JSON.stringify(namedRow);
  expect(namedRow.to).toBe('maintainers@nucleate.test');
  expect(namedPayload).toContain('Attributed board shortcut');
  expect(namedPayload).toContain('Anton Example');
  expect(namedPayload).not.toContain('alpha.member2@nucleate.test');
  expect(namedPayload).not.toContain(idOf('member2'));
});

it('recovers from transient D1 failure on maintainer feedback pass via retry and via DO alarm, delivering exactly once (Epic 10 M1)', async () => {
  await env.DIRECTORY.exec('DELETE FROM outbox');
  const [lead, alma] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1')]);

  // Create two feedback items: one recovered by lead retry, one self-healed by DO alarm.
  expect(
    (
      await alma.submit(
        sample({
          kind: 'problem',
          body: 'Retry-recovered maintainer bug',
          page: '/alpha/board',
          shareNameWithMaintainers: false,
        }),
      )
    ).status,
  ).toBe(200);
  at('2037-03-26T12:05:00Z');
  expect(
    (
      await alma.submit(
        sample({
          kind: 'idea',
          body: 'Alarm-recovered maintainer idea',
          page: '/alpha/home',
          shareNameWithMaintainers: true,
        }),
      )
    ).status,
  ).toBe(200);

  const items = (await alma.read()).data?.items ?? [];
  const retryItem = items.find((item) => item.body === 'Retry-recovered maintainer bug');
  const alarmItem = items.find((item) => item.body === 'Alarm-recovered maintainer idea');
  if (!retryItem || !alarmItem) throw new Error('Expected both feedback items.');

  // 1. Simulate a transient D1 failure during the first POST /pass on retryItem.
  at('2037-03-26T12:10:00Z');
  const prepareOriginal = env.DIRECTORY.prepare.bind(env.DIRECTORY);
  const failOutboxOnce = vi.spyOn(env.DIRECTORY, 'prepare').mockImplementation((query: string) => {
    if (query.toLowerCase().includes('insert into') && query.toLowerCase().includes('outbox')) {
      throw new Error('Simulated transient D1 outage');
    }
    return prepareOriginal(query);
  });

  const failedFirstPass = await lead.send(`/feedback/${retryItem.id}/pass`, {}, 'POST');
  expect(failedFirstPass.status).toBe(500);
  failOutboxOnce.mockRestore();

  // Outbox still has 0 rows because D1 failed before writing.
  expect(
    (await env.DIRECTORY.prepare('SELECT id FROM outbox').all<{ id: string }>()).results,
  ).toHaveLength(0);

  // Retrying POST /pass at a later timestamp preserves original passedToMaintainersAt and delivers once.
  at('2037-03-26T12:12:00Z');
  const recoveredPass = await lead.send(`/feedback/${retryItem.id}/pass`, {}, 'POST');
  expect(recoveredPass.status).toBe(200);
  const recoveredList = await recoveredPass.json<{
    items: { id: string; passedToMaintainersAt: string | null }[];
  }>();
  expect(recoveredList.items.find((i) => i.id === retryItem.id)?.passedToMaintainersAt).toBe(
    '2037-03-26T12:10:00.000Z',
  );

  // Calling pass a third time after confirmation does not duplicate the outbox row.
  const thirdPass = await lead.send(`/feedback/${retryItem.id}/pass`, {}, 'POST');
  expect(thirdPass.status).toBe(200);

  const afterRetry = (
    await env.DIRECTORY.prepare('SELECT id, message FROM outbox').all<{
      id: string;
      message: string;
    }>()
  ).results;
  expect(afterRetry.map((row) => row.id)).toEqual([`maintainer-feedback:${retryItem.id}`]);

  const alphaStub = env.CHAPTER.getByName('demo-alpha');
  const alarmStateOf = (id: string) =>
    runInDurableObject(alphaStub, async (_, { storage }) => ({
      alarm: await storage.getAlarm(),
      retry: storage.kv.get<{ attempts: number; retryAt: number }>(
        `feedback.maintainerRetry:${id}`,
      ),
      legacy: storage.kv.get('feedback.maintainerRetry'),
    }));

  // 2. Simulate a transient D1 failure on alarmItem, then let the chapter DO alarm self-heal without any retry click.
  at('2037-03-26T12:20:00Z');
  const baselineAlarm = (await alarmStateOf(alarmItem.id)).alarm;
  const failOutboxForAlarm = vi
    .spyOn(env.DIRECTORY, 'prepare')
    .mockImplementation((query: string) => {
      if (query.toLowerCase().includes('insert into') && query.toLowerCase().includes('outbox')) {
        throw new Error('Simulated Worker crash before D1 write');
      }
      return prepareOriginal(query);
    });
  expect((await lead.send(`/feedback/${alarmItem.id}/pass`, {}, 'POST')).status).toBe(500);
  failOutboxForAlarm.mockRestore();

  // Maintainer fallback alarm is scheduled for +60s and outbox still has only retryItem before alarm fires.
  expect(await alarmStateOf(alarmItem.id)).toEqual({
    alarm: Date.parse('2037-03-26T12:21:00Z'),
    retry: { attempts: 0, retryAt: Date.parse('2037-03-26T12:21:00Z') },
    legacy: undefined,
  });
  expect(
    (await env.DIRECTORY.prepare('SELECT id FROM outbox').all<{ id: string }>()).results.map(
      (r) => r.id,
    ),
  ).toEqual([`maintainer-feedback:${retryItem.id}`]);

  // Running the DO alarm sweeps the unconfirmed feedback row into D1 outbox, clears retry KV, and restores baseline alarm (no 60s re-wake loop).
  at('2037-03-26T12:21:00Z');
  expect(await runDurableObjectAlarm(alphaStub)).toBe(true);
  expect(await alarmStateOf(alarmItem.id)).toEqual({
    alarm: baselineAlarm,
    retry: undefined,
    legacy: undefined,
  });

  const afterAlarm = (
    await env.DIRECTORY.prepare('SELECT id, message FROM outbox ORDER BY created_at').all<{
      id: string;
      message: string;
    }>()
  ).results;
  expect(afterAlarm.map((row) => row.id)).toEqual([
    `maintainer-feedback:${retryItem.id}`,
    `maintainer-feedback:${alarmItem.id}`,
  ]);
  const alarmRow = afterAlarm.find((row) => row.id === `maintainer-feedback:${alarmItem.id}`);
  expect(alarmRow?.message).toContain('Alarm-recovered maintainer idea');
  expect(alarmRow?.message).toContain('Alma Example');

  // 3. Alarm-recovered anonymous feedback (shareNameWithMaintainers: false) must redact name, email, and memberId.
  await env.DIRECTORY.exec('DELETE FROM outbox');
  at('2037-03-26T12:30:00Z');
  expect(
    (
      await alma.submit(
        sample({
          kind: 'problem',
          body: 'Anonymous alarm-recovered bug',
          page: '/alpha/focus',
          shareNameWithMaintainers: false,
        }),
      )
    ).status,
  ).toBe(200);
  const anonItem = (await alma.read()).data?.items.find(
    (i) => i.body === 'Anonymous alarm-recovered bug',
  );
  if (!anonItem) throw new Error('Expected anonymous alarm item.');
  const failAnon = vi.spyOn(env.DIRECTORY, 'prepare').mockImplementation((query: string) => {
    if (query.toLowerCase().includes('insert into') && query.toLowerCase().includes('outbox')) {
      throw new Error('Simulated D1 outage for anonymous item');
    }
    return prepareOriginal(query);
  });
  expect((await lead.send(`/feedback/${anonItem.id}/pass`, {}, 'POST')).status).toBe(500);
  failAnon.mockRestore();

  at('2037-03-26T12:31:00Z');
  expect(await runDurableObjectAlarm(alphaStub)).toBe(true);
  expect(await alarmStateOf(anonItem.id)).toEqual({
    alarm: baselineAlarm,
    retry: undefined,
    legacy: undefined,
  });
  const anonOutbox = await env.DIRECTORY.prepare('SELECT id, "to", link, message FROM outbox').all<{
    id: string;
    to: string;
    link: string;
    message: string;
  }>();
  expect(anonOutbox.results).toHaveLength(1);
  const anonJson = JSON.stringify(anonOutbox.results[0]);
  expect(anonJson).toContain('Anonymous alarm-recovered bug');
  expect(anonJson).toContain('Anonymous (name not shared)');
  expect(anonJson).not.toContain('Alma');
  expect(anonJson).not.toContain('alpha.member1@nucleate.test');
  expect(anonJson).not.toContain(idOf('member1'));

  // 4. If a member is removed before the alarm flushes, their deleted feedback and name must NOT be delivered.
  await env.DIRECTORY.exec('DELETE FROM outbox');
  at('2037-03-26T12:40:00Z');
  expect(
    (
      await alma.submit(
        sample({
          kind: 'idea',
          body: 'Deleted member secret feedback',
          page: '/alpha/board',
          shareNameWithMaintainers: true,
        }),
      )
    ).status,
  ).toBe(200);
  const deletedItem = (await alma.read()).data?.items.find(
    (i) => i.body === 'Deleted member secret feedback',
  );
  if (!deletedItem) throw new Error('Expected item to delete before flush.');
  const failBeforeRemoval = vi
    .spyOn(env.DIRECTORY, 'prepare')
    .mockImplementation((query: string) => {
      if (query.toLowerCase().includes('insert into') && query.toLowerCase().includes('outbox')) {
        throw new Error('Simulated transient D1 outage before member removal');
      }
      return prepareOriginal(query);
    });
  expect((await lead.send(`/feedback/${deletedItem.id}/pass`, {}, 'POST')).status).toBe(500);
  failBeforeRemoval.mockRestore();

  // Lead removes Alma before the alarm fires -> her feedback rows are erased.
  expect(
    (await lead.send(`/people/${idOf('member1')}`, { status: 'removed' }, 'PATCH')).status,
  ).toBe(200);
  at('2037-03-26T12:41:00Z');
  await runDurableObjectAlarm(alphaStub);
  expect(
    (await env.DIRECTORY.prepare('SELECT id FROM outbox').all<{ id: string }>()).results,
  ).toEqual([]);
  expect(await alarmStateOf(deletedItem.id)).toEqual({
    alarm: baselineAlarm,
    retry: undefined,
    legacy: undefined,
  });

  // 5. Persistent D1 failure halts alarm retries cleanly after bounded exponential backoff (no infinite loop).
  const coord = await signedIn('alpha.coordinator');
  at('2037-03-26T13:00:00Z');
  expect(
    (
      await coord.submit(
        sample({ kind: 'problem', body: 'Bounded retry item', page: '/alpha/board' }),
      )
    ).status,
  ).toBe(200);
  const boundedItem = (await coord.read()).data?.items[0];
  if (!boundedItem) throw new Error('Expected bounded retry item.');
  const errorLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const alwaysFail = vi.spyOn(env.DIRECTORY, 'prepare').mockImplementation((query: string) => {
    if (query.toLowerCase().includes('insert into') && query.toLowerCase().includes('outbox')) {
      throw new Error('Simulated persistent D1 outage');
    }
    return prepareOriginal(query);
  });
  expect((await lead.send(`/feedback/${boundedItem.id}/pass`, {}, 'POST')).status).toBe(500);
  // An unrelated alarm firing before retry.retryAt (+30s) must not flush or consume an attempt.
  at(Date.parse('2037-03-26T13:00:30Z'));
  expect(await runDurableObjectAlarm(alphaStub)).toBe(true);
  expect(await alarmStateOf(boundedItem.id)).toEqual({
    alarm: Date.parse('2037-03-26T13:01:00Z'),
    retry: { attempts: 0, retryAt: Date.parse('2037-03-26T13:01:00Z') },
    legacy: undefined,
  });
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const attemptAt = Date.parse('2037-03-26T13:00:00Z') + attempt * 60 * 60_000;
    at(attemptAt);
    expect(await runDurableObjectAlarm(alphaStub), `bounded attempt ${attempt}`).toBe(true);
    const state = await alarmStateOf(boundedItem.id);
    if (attempt < 6) {
      expect(state.retry).toEqual({
        attempts: attempt,
        retryAt: attemptAt + 60_000 * 2 ** (attempt - 1),
      });
    } else {
      // After 6 failed alarm attempts, retry state is dropped and alarm returns to baseline (no infinite re-wake).
      expect(state.retry).toBeUndefined();
      expect(state.alarm).toBe(baselineAlarm);
    }
  }
  expect(errorLog).toHaveBeenCalledWith(
    `dropping maintainer feedback delivery ${boundedItem.id} after 6 retries`,
  );
  alwaysFail.mockRestore();
  errorLog.mockRestore();
  // Once retries are exhausted, unrelated alarms do not flush again.
  at('2037-03-26T20:00:00Z');
  await runInDurableObject(alphaStub, async (instance) => {
    await instance.alarm();
  });
  expect(
    (await env.DIRECTORY.prepare('SELECT id FROM outbox').all<{ id: string }>()).results,
  ).toEqual([]);
  expect(await alarmStateOf(boundedItem.id)).toEqual({
    alarm: baselineAlarm,
    retry: undefined,
    legacy: undefined,
  });
});
