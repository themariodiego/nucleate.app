import {
  eventDetailSchema,
  eventsSchema,
  inviteRefusedSchema,
  pendingInvitationsSchema,
} from '@nucleate/shared';
import { chapterHealthSchema } from '@nucleate/shared/health';
import {
  confirmMembersImportResultSchema,
  importContextSchema,
  importEventsRefusedSchema,
  importLimits,
  importPastEventsResultSchema,
  importRequestChangedSchema,
  previewMembersImportResultSchema,
} from '@nucleate/shared/imports';
import { chapterSettingsSchema } from '@nucleate/shared/settings-history';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN}` };
type Asked = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

const ask = (path: string, { headers, ...init }: Asked = {}, where: Env = env) =>
  worker.fetch(
    new Request(origin + path, { ...init, headers: { Origin: origin, ...headers } }),
    where,
  );
const cookieOf = (answer: Response) => (answer.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';
const rows = async (table: string) =>
  (await env.DIRECTORY.prepare(`SELECT * FROM ${table}`).all()).results;

async function signedIn(person: string, chapter = person.split('.')[0]) {
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST' });
  const headers = { Cookie: cookieOf(door), 'Content-Type': 'application/json' };
  const meRes = await ask(`/api/c/${chapter}/me`, { headers });
  const me = await meRes.json<{ member: { id: string } }>();
  return {
    headers: { ...headers, 'X-Expected-Member': me.member.id },
    rawHeaders: headers,
    memberId: me.member.id,
    chapter,
  };
}

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM sessions; DELETE FROM outbox');
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

afterEach(() => {
  vi.restoreAllMocks();
});

it('previews member imports with chapter-local status only and never discloses accounts in other chapters (AC1)', async () => {
  const lead = await signedIn('alpha.lead');
  // Invite one address in Alpha already.
  const preInvite = await ask('/api/c/alpha/invitations', {
    method: 'POST',
    headers: lead.headers,
    body: JSON.stringify({
      people: [{ email: 'already.waiting@nucleate.test', role: 'member' }],
    }),
  });
  expect(preInvite.status).toBe(201);

  const res = await ask('/api/c/alpha/imports/members/preview', {
    method: 'POST',
    headers: lead.headers,
    body: JSON.stringify({
      people: [
        // Existing member of Alpha -> chapter-local 'member'.
        { email: 'alpha.member1@nucleate.test', role: 'member' },
        // Already invited in Alpha -> chapter-local 'invited'.
        { email: 'already.waiting@nucleate.test', role: 'coordinator' },
        // Member of Beta (another chapter!) -> MUST report 'ready', identical to a stranger!
        { email: 'beta.member1@nucleate.test', role: 'member' },
        // Brand new email -> 'ready'.
        { email: 'brand.new@nucleate.test', role: 'lead' },
      ],
    }),
  });
  expect(res.status).toBe(200);
  const preview = previewMembersImportResultSchema.parse(await res.json());
  expect(preview.statuses).toEqual([
    { email: 'alpha.member1@nucleate.test', status: 'member' },
    { email: 'already.waiting@nucleate.test', status: 'invited' },
    { email: 'beta.member1@nucleate.test', status: 'ready' },
    { email: 'brand.new@nucleate.test', status: 'ready' },
  ]);
});

it('confirms member invitations idempotently, writes outbox links, and records count-only audit entry without emails (AC1)', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-12T12:00:00Z'));
  const lead = await signedIn('alpha.lead');
  const requestId = crypto.randomUUID();
  const body = JSON.stringify({
    requestId,
    people: [
      { email: 'astrid.example@nucleate.test', role: 'coordinator' },
      { email: 'emil.example@nucleate.test', role: 'member' },
    ],
  });

  const first = await ask('/api/c/alpha/imports/members', {
    method: 'POST',
    headers: lead.headers,
    body,
  });
  expect(first.status).toBe(201);
  expect(confirmMembersImportResultSchema.parse(await first.json())).toEqual({
    memberId: lead.memberId,
    invitedCount: 2,
  });

  // Retrying with the same requestId is idempotent and does not send duplicate outbox links.
  const retry = await ask('/api/c/alpha/imports/members', {
    method: 'POST',
    headers: lead.headers,
    body,
  });
  expect(retry.status).toBe(201);
  expect(confirmMembersImportResultSchema.parse(await retry.json())).toEqual({
    memberId: lead.memberId,
    invitedCount: 2,
  });

  // Reusing the same requestId with a changed payload returns 409 { refused: 'changed' }.
  const changedPayload = await ask('/api/c/alpha/imports/members', {
    method: 'POST',
    headers: lead.headers,
    body: JSON.stringify({
      requestId,
      people: [{ email: 'different.person@nucleate.test', role: 'member' }],
    }),
  });
  expect(changedPayload.status).toBe(409);
  expect(importRequestChangedSchema.parse(await changedPayload.json())).toEqual({
    refused: 'changed',
  });

  const outbox = await rows('outbox ORDER BY "to"');
  expect(outbox.map((row) => row.to)).toEqual([
    'astrid.example@nucleate.test',
    'emil.example@nucleate.test',
  ]);

  const pending = pendingInvitationsSchema.parse(
    await (await ask('/api/c/alpha/invitations', { headers: lead.headers })).json(),
  );
  expect(pending.invitations.map(({ email, role }) => ({ email, role }))).toEqual([
    { email: 'astrid.example@nucleate.test', role: 'coordinator' },
    { email: 'emil.example@nucleate.test', role: 'member' },
  ]);

  // Audit log records the batch count only — never the invited email addresses!
  const settingsRes = await ask('/api/c/alpha/settings', { headers: lead.headers });
  const settings = chapterSettingsSchema.parse(await settingsRes.json());
  expect(settings.history[0]).toMatchObject({
    kind: 'members-imported',
    count: 2,
  });
  expect(JSON.stringify(settings.history)).not.toContain('astrid.example@nucleate.test');

  // Re-submitting with a new requestId for already-invited addresses returns 409 refused.
  const duplicate = await ask('/api/c/alpha/imports/members', {
    method: 'POST',
    headers: lead.headers,
    body: JSON.stringify({
      requestId: crypto.randomUUID(),
      people: [{ email: 'astrid.example@nucleate.test', role: 'member' }],
    }),
  });
  expect(duplicate.status).toBe(409);
  expect(inviteRefusedSchema.parse(await duplicate.json())).toEqual({
    refused: [{ email: 'astrid.example@nucleate.test', reason: 'invited' }],
  });
});

it('imports past events idempotently into past events, event detail, chapter health, and audit log (AC2)', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-12T12:00:00Z'));
  const lead = await signedIn('alpha.lead');

  const ctxRes = await ask('/api/c/alpha/imports', { headers: lead.headers });
  expect(ctxRes.status).toBe(200);
  const ctx = importContextSchema.parse(await ctxRes.json());
  expect(ctx.today).toBe('2026-12-12');

  const requestId = crypto.randomUUID();
  const payload = JSON.stringify({
    requestId,
    events: [
      {
        title: 'Autumn Founders Mixer',
        date: '2026-10-14',
        attendance: 48,
        signups: 60,
        location: 'Copenhagen Bio Lab',
        description: 'Strong turnout.',
      },
      {
        title: 'Same Day Seminar',
        date: '2026-12-12',
        attendance: 22,
      },
    ],
  });

  const first = await ask('/api/c/alpha/imports/events', {
    method: 'POST',
    headers: lead.headers,
    body: payload,
  });
  expect(first.status).toBe(201);
  const imported = importPastEventsResultSchema.parse(await first.json());
  expect(imported.importedCount).toBe(2);
  expect(imported.events).toHaveLength(2);

  // Retry with the same requestId returns the exact same imported events without duplicating rows.
  const retry = await ask('/api/c/alpha/imports/events', {
    method: 'POST',
    headers: lead.headers,
    body: payload,
  });
  expect(retry.status).toBe(201);
  expect(importPastEventsResultSchema.parse(await retry.json())).toEqual(imported);

  // Reusing the same requestId with a changed payload returns 409 { refused: 'changed' }.
  const changedPayload = await ask('/api/c/alpha/imports/events', {
    method: 'POST',
    headers: lead.headers,
    body: JSON.stringify({
      requestId,
      events: [
        {
          title: 'Autumn Founders Mixer',
          date: '2026-10-14',
          attendance: 99,
        },
      ],
    }),
  });
  expect(changedPayload.status).toBe(409);
  expect(importEventsRefusedSchema.parse(await changedPayload.json())).toEqual({
    refused: 'changed',
  });

  // Visible in GET /events under past with attendance count.
  const eventsRes = await ask('/api/c/alpha/events', { headers: lead.headers });
  const listed = eventsSchema.parse(await eventsRes.json());
  expect(listed.past).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ title: 'Autumn Founders Mixer', attended: 48 }),
      expect.objectContaining({ title: 'Same Day Seminar', attended: 22 }),
    ]),
  );

  // Visible in GET /events/:id with importedAttendance and importedSignups.
  const mixerId = imported.events[0]?.id ?? '';
  const detailRes = await ask(`/api/c/alpha/events/${mixerId}`, { headers: lead.headers });
  const detail = eventDetailSchema.parse(await detailRes.json());
  expect(detail).toMatchObject({
    title: 'Autumn Founders Mixer',
    location: 'Copenhagen Bio Lab',
    description: 'Strong turnout.',
    signupOpen: false,
    importedAttendance: 48,
    importedSignups: 60,
  });

  // Imported past events cannot have wrap-up reports published via direct API call.
  const wrapAttempt = await ask(`/api/c/alpha/events/${mixerId}/crew`, {
    method: 'PUT',
    headers: lead.headers,
    body: JSON.stringify({
      kind: 'wrap',
      expectedMember: lead.memberId,
      attended: 48,
      worked: 'Good turnout',
      change: 'Start on time',
    }),
  });
  expect(wrapAttempt.status).toBe(409);
  expect(await wrapAttempt.json()).toEqual({ refused: 'closed' });

  // Reflected in Chapter health with source: 'imported'.
  const healthRes = await ask('/api/c/alpha/health', { headers: lead.headers });
  const health = chapterHealthSchema.parse(await healthRes.json());
  expect(health.events.recent).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: mixerId,
        title: 'Autumn Founders Mixer',
        date: '2026-10-14',
        signups: 60,
        attended: 48,
        source: 'imported',
      }),
    ]),
  );

  // Audit log entry recorded.
  const settingsRes = await ask('/api/c/alpha/settings', { headers: lead.headers });
  const settings = chapterSettingsSchema.parse(await settingsRes.json());
  expect(settings.history[0]).toMatchObject({ kind: 'events-imported', count: 2 });

  // Future dates are rejected on the server edge with 409 futureDate.
  const future = await ask('/api/c/alpha/imports/events', {
    method: 'POST',
    headers: lead.headers,
    body: JSON.stringify({
      requestId: crypto.randomUUID(),
      events: [{ title: 'Tomorrow Meetup', date: '2026-12-13', attendance: 10 }],
    }),
  });
  expect(future.status).toBe(409);
  expect(importEventsRefusedSchema.parse(await future.json())).toEqual({ refused: 'futureDate' });
});

it('enforces lead-only access (403), expected member binding (412), formula-prefix rejection (400), and body limit (413)', async () => {
  const lead = await signedIn('alpha.lead');
  const coord = await signedIn('alpha.coordinator');
  const member = await signedIn('alpha.member1');

  for (const nonLead of [coord, member]) {
    expect((await ask('/api/c/alpha/imports', { headers: nonLead.headers })).status).toBe(403);
    expect(
      (
        await ask('/api/c/alpha/imports/members/preview', {
          method: 'POST',
          headers: nonLead.headers,
          body: JSON.stringify({ people: [{ email: 'x@nucleate.test', role: 'member' }] }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await ask('/api/c/alpha/imports/members', {
          method: 'POST',
          headers: nonLead.headers,
          body: JSON.stringify({
            requestId: crypto.randomUUID(),
            people: [{ email: 'x@nucleate.test', role: 'member' }],
          }),
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await ask('/api/c/alpha/imports/events', {
          method: 'POST',
          headers: nonLead.headers,
          body: JSON.stringify({
            requestId: crypto.randomUUID(),
            events: [{ title: 'Old Event', date: '2025-01-01', attendance: 5 }],
          }),
        })
      ).status,
    ).toBe(403);
  }

  // Wrong X-Expected-Member -> 412 across every import endpoint.
  const wrongMember = { ...lead.rawHeaders, 'X-Expected-Member': member.memberId };
  expect((await ask('/api/c/alpha/imports', { headers: wrongMember })).status).toBe(412);
  expect(
    (
      await ask('/api/c/alpha/imports/members/preview', {
        method: 'POST',
        headers: wrongMember,
        body: JSON.stringify({ people: [{ email: 'x@nucleate.test', role: 'member' }] }),
      })
    ).status,
  ).toBe(412);
  expect(
    (
      await ask('/api/c/alpha/imports/members', {
        method: 'POST',
        headers: wrongMember,
        body: JSON.stringify({
          requestId: crypto.randomUUID(),
          people: [{ email: 'x@nucleate.test', role: 'member' }],
        }),
      })
    ).status,
  ).toBe(412);
  expect(
    (
      await ask('/api/c/alpha/imports/events', {
        method: 'POST',
        headers: wrongMember,
        body: JSON.stringify({
          requestId: crypto.randomUUID(),
          events: [{ title: 'Old Event', date: '2025-01-01', attendance: 5 }],
        }),
      })
    ).status,
  ).toBe(412);

  // Formula-prefix rejection at server edge -> 400.
  expect(
    (
      await ask('/api/c/alpha/imports/events', {
        method: 'POST',
        headers: lead.headers,
        body: JSON.stringify({
          requestId: crypto.randomUUID(),
          events: [{ title: ' =HYPERLINK("evil")', date: '2025-01-01', attendance: 5 }],
        }),
      })
    ).status,
  ).toBe(400);

  // Oversized payload > 500 KB -> 413.
  expect(
    (
      await ask('/api/c/alpha/imports/events', {
        method: 'POST',
        headers: lead.headers,
        body: 'x'.repeat(importLimits.bytes + 100),
      })
    ).status,
  ).toBe(413);
});

it('rolls back invitations, audit_log, and import_requests when directory.batch fails so retrying with the same requestId succeeds', async () => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2026-12-12T12:00:00Z'));
  const lead = await signedIn('alpha.lead');
  const coord = await signedIn('alpha.coordinator');
  const requestId = crypto.randomUUID();
  const body = JSON.stringify({
    requestId,
    people: [
      { email: 'rollback.one@nucleate.test', role: 'coordinator' },
      { email: 'rollback.two@nucleate.test', role: 'member' },
    ],
  });

  const withDirectoryBatch = (batch: D1Database['batch']): Env => ({
    ...env,
    DIRECTORY: new Proxy(env.DIRECTORY, {
      get(target, prop, receiver): unknown {
        if (prop === 'batch') return batch;
        const value: unknown = Reflect.get(target, prop, receiver);
        return typeof value === 'function' ? (value.bind(target) as unknown) : value;
      },
    }),
  });

  const failingEnv = withDirectoryBatch(() => Promise.reject(new Error('D1 batch failed')));

  const failed = await ask(
    '/api/c/alpha/imports/members',
    { method: 'POST', headers: lead.headers, body },
    failingEnv,
  );
  expect(failed.status).toBe(500);

  // No orphaned invitations, audit entries, or outbox rows remain.
  const pendingAfterFailure = pendingInvitationsSchema.parse(
    await (await ask('/api/c/alpha/invitations', { headers: lead.headers })).json(),
  );
  expect(pendingAfterFailure.invitations).toEqual([]);
  const settingsAfterFailure = chapterSettingsSchema.parse(
    await (await ask('/api/c/alpha/settings', { headers: lead.headers })).json(),
  );
  expect(
    settingsAfterFailure.history.some(
      (entry) => 'kind' in entry && entry.kind === 'members-imported',
    ),
  ).toBe(false);
  expect(await rows('outbox')).toEqual([]);

  // Retrying with the exact same requestId now succeeds and writes invitations, outbox, and audit log.
  const retried = await ask('/api/c/alpha/imports/members', {
    method: 'POST',
    headers: lead.headers,
    body,
  });
  expect(retried.status).toBe(201);
  expect(confirmMembersImportResultSchema.parse(await retried.json())).toEqual({
    memberId: lead.memberId,
    invitedCount: 2,
  });
  const pendingAfterRetry = pendingInvitationsSchema.parse(
    await (await ask('/api/c/alpha/invitations', { headers: lead.headers })).json(),
  );
  expect(pendingAfterRetry.invitations.map(({ email }) => email)).toEqual([
    'rollback.one@nucleate.test',
    'rollback.two@nucleate.test',
  ]);
  expect((await rows('outbox ORDER BY "to"')).map((row) => row.to)).toEqual([
    'rollback.one@nucleate.test',
    'rollback.two@nucleate.test',
  ]);

  // Even if the lead is concurrently demoted before rollback runs, rollback still cleans up orphans.
  const promote = await ask(`/api/c/alpha/people/${coord.memberId}`, {
    method: 'PATCH',
    headers: lead.headers,
    body: JSON.stringify({ role: 'lead' }),
  });
  expect(promote.status).toBe(200);

  const demotingEnv = withDirectoryBatch(async () => {
    const demote = await ask(`/api/c/alpha/people/${lead.memberId}`, {
      method: 'PATCH',
      headers: coord.headers,
      body: JSON.stringify({ role: 'member' }),
    });
    expect(demote.status).toBe(200);
    throw new Error('D1 batch failed after demotion');
  });

  const demotedFail = await ask(
    '/api/c/alpha/imports/members',
    {
      method: 'POST',
      headers: lead.headers,
      body: JSON.stringify({
        requestId: crypto.randomUUID(),
        people: [{ email: 'orphan.check@nucleate.test', role: 'member' }],
      }),
    },
    demotingEnv,
  );
  expect(demotedFail.status).toBe(500);

  const pendingAfterDemotion = pendingInvitationsSchema.parse(
    await (await ask('/api/c/alpha/invitations', { headers: coord.headers })).json(),
  );
  expect(pendingAfterDemotion.invitations.map(({ email }) => email)).toEqual([
    'rollback.one@nucleate.test',
    'rollback.two@nucleate.test',
  ]);
});
