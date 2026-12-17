import { env } from 'cloudflare:workers';
import { chapterHealthSchema } from '@nucleate/shared/health';
import { beforeEach, expect, it, vi } from 'vitest';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const baseTime = Date.parse('2037-04-02T12:00:00Z'); // Thursday
const day = 86_400_000;
const hour = 3_600_000;
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const at = (ms: number) => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(ms));
};

async function signedIn(person: string, chapter = 'alpha') {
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
    ask(`/api/c/${chapter}${path}`, {
      method,
      headers: { ...headers, ...extra },
      body: method === 'GET' ? null : JSON.stringify(body),
    });
  const readHealth = async (extra?: Record<string, string>) => {
    const res = await ask(`/api/c/${chapter}/health`, { headers: { ...headers, ...extra } });
    return {
      status: res.status,
      data: res.ok ? chapterHealthSchema.parse(await res.json()) : undefined,
    };
  };
  const exportHealth = async (extra?: Record<string, string>) => {
    const res = await ask(`/api/c/${chapter}/health/export`, { headers: { ...headers, ...extra } });
    return {
      status: res.status,
      headers: res.headers,
      text: res.ok ? await res.text() : '',
    };
  };
  return { headers, send, readHealth, exportHealth };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  at(baseTime);
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

it('allows leads alone to read and export chapter health and enforces member binding and isolation', async () => {
  const [lead, coord, member, betaLead] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.coordinator'),
    signedIn('alpha.member1'),
    signedIn('beta.lead'),
  ]);

  expect((await ask('/api/c/alpha/health')).status).toBe(401);
  expect((await ask('/api/c/alpha/health/export')).status).toBe(401);

  for (const nonLead of [coord, member]) {
    expect((await nonLead.readHealth()).status).toBe(403);
    expect((await nonLead.exportHealth()).status).toBe(403);
  }

  // Another chapter's lead receives 404 before any store is touched.
  expect((await betaLead.send('/health', {}, 'GET')).status).toBe(404);
  expect((await betaLead.send('/health/export', {}, 'GET')).status).toBe(404);

  // Wrong expected member returns 412.
  expect((await lead.readHealth({ 'X-Expected-Member': 'member-demo-alpha.member1' })).status).toBe(
    412,
  );
  expect(
    (await lead.exportHealth({ 'X-Expected-Member': 'member-demo-alpha.member1' })).status,
  ).toBe(412);

  // Lead succeeds on both JSON and CSV export.
  const ok = await lead.readHealth({ 'X-Expected-Member': 'member-demo-alpha.lead' });
  expect(ok.status).toBe(200);
  expect(ok.data?.memberId).toBe('member-demo-alpha.lead');
  const csv = await lead.exportHealth({ 'X-Expected-Member': 'member-demo-alpha.lead' });
  expect(csv.status).toBe(200);
  expect(csv.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
  expect(csv.headers.get('Content-Disposition')).toBe(
    'attachment; filename="alpha-health-2037-04-02.csv"',
  );
  expect(csv.text).toContain('Section,Metric,Period,Value,Details,How it is counted');
});

it('excludes focus sessions and weekly goals from active members and omits all member names', async () => {
  const [lead, member1] = await Promise.all([signedIn('alpha.lead'), signedIn('alpha.member1')]);

  // Advance 20 days so all seeded demo actions fall outside the 14-day window.
  at(baseTime + 20 * day);
  const quiet = await lead.readHealth();
  expect(quiet.data?.activeMembers).toEqual({ active: 0, total: 5, windowDays: 14 });

  // Member1 starts and ends a 30-minute focus session and updates their weekly focus goal.
  const sessionId = crypto.randomUUID();
  expect(
    (
      await member1.send('/sessions', {
        id: sessionId,
        label: 'Private reading',
        taskId: null,
        minutes: 25,
      })
    ).status,
  ).toBe(201);
  at(baseTime + 20 * day + 30 * 60_000);
  expect(
    (
      await member1.send(`/sessions/${sessionId}/end`, {
        record: { done: 'Read papers.', share: false },
      })
    ).status,
  ).toBe(200);
  expect((await member1.send('/sessions/goal', { hours: 8 }, 'PUT')).status).toBe(200);

  // Still 0 active members — focus sessions and focus goals are never counted or exposed.
  const afterFocus = await lead.readHealth();
  expect(afterFocus.data?.activeMembers).toEqual({ active: 0, total: 5, windowDays: 14 });

  const jsonText = JSON.stringify(afterFocus.data);
  const csv = (await lead.exportHealth()).text;
  for (const forbidden of [
    'Asta Example',
    'Aksel Example',
    'Alma Example',
    'Anton Example',
    'Agnes Example',
    'Private reading',
    'Read papers.',
  ]) {
    expect(jsonText).not.toContain(forbidden);
    expect(csv).not.toContain(forbidden);
  }
});

it('computes weekly tasks, claim/review medians, onboarding completion and event attendance with CSV formula protection', async () => {
  const [lead, coord, member1] = await Promise.all([
    signedIn('alpha.lead'),
    signedIn('alpha.coordinator'),
    signedIn('alpha.member1'),
  ]);

  // Publish a task at T0, claim it 12 hours later, submit 2 hours later, approve 6 hours later.
  const created = await lead.send('/tasks', {
    title: 'Design sponsor deck',
    why: 'Partners need a clear overview.',
    done: 'Deck shared in Drive.',
    size: 'medium',
    state: 'open',
    teamId: null,
    due: null,
    playbookId: null,
  });
  expect(created.status).toBe(201);
  const { id: taskId } = await created.json<{ id: string }>();

  at(baseTime + 12 * hour);
  expect((await member1.send(`/tasks/${taskId}/claim`, {})).status).toBe(200);
  at(baseTime + 14 * hour);
  expect(
    (
      await member1.send(`/tasks/${taskId}/submit`, {
        note: 'Uploaded slides.',
        links: ['https://example.com/deck'],
      })
    ).status,
  ).toBe(200);
  at(baseTime + 20 * hour);
  expect((await lead.send(`/tasks/${taskId}/approve`, {})).status).toBe(200);

  // Create and publish a draft event with a formula-triggering title, sign up 2 members, end it, and wrap up.
  const draftId = crypto.randomUUID();
  const eventId = `draft-${draftId}`;
  expect(
    (
      await lead.send('/event-drafts', {
        expectedMember: 'member-demo-alpha.lead',
        id: draftId,
        title: '=SUM(A1:A2) Spring Kickoff',
      })
    ).status,
  ).toBe(204);
  const startsAt = new Date(baseTime + 24 * hour).toISOString();
  const endsAt = new Date(baseTime + 25 * hour).toISOString();
  expect(
    (
      await lead.send(
        `/event-drafts/${eventId}`,
        {
          expectedMember: 'member-demo-alpha.lead',
          base: 0,
          publish: true,
          title: '=SUM(A1:A2) Spring Kickoff',
          description: 'Kickoff session.',
          audience: 'Members',
          location: 'Room 1',
          startsAt,
          endsAt,
          capacity: 20,
        },
        'PUT',
      )
    ).status,
  ).toBe(204);
  expect(
    (
      await coord.send(
        `/events/${eventId}/signup`,
        { expectedMember: 'member-demo-alpha.coordinator', joined: true },
        'PUT',
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await member1.send(
        `/events/${eventId}/signup`,
        { expectedMember: 'member-demo-alpha.member1', joined: true },
        'PUT',
      )
    ).status,
  ).toBe(200);

  at(baseTime + 26 * hour);
  expect(
    (
      await lead.send(
        `/events/${eventId}/crew`,
        {
          kind: 'wrap',
          expectedMember: 'member-demo-alpha.lead',
          attended: 3,
          worked: 'Walk-ins packed the room.',
          change: 'Start on time.',
        },
        'PUT',
      )
    ).status,
  ).toBe(200);

  const health = (await lead.readHealth()).data;
  expect(health).toBeDefined();
  // Two claimed tasks exist: demo-alpha-finished (0 min) and our new task (720 min) -> median 360 min.
  expect(health?.timeToClaim).toEqual({ medianMinutes: 360, sampleSize: 2 });
  // Two review cycles exist: demo-alpha-finished (72h = 4320 min) and our new task (6h = 360 min) -> median 2340 min.
  expect(health?.timeInReview).toEqual({ medianMinutes: 2340, sampleSize: 2 });
  // Current week opened: demo-alpha-task-1 + our new task = 2; done: demo-alpha-finished + our new task = 2.
  expect(health?.tasksPerWeek[0]).toMatchObject({ opened: 2, done: 2 });
  // Past event sign-ups vs attendance: 2 confirmed, 3 attended (walk-ins) = 150%.
  expect(health?.events).toMatchObject({
    totalEvents: 1,
    totalSignups: 2,
    totalAttended: 3,
    attendancePercent: 150,
  });

  // Export neutralizes the leading '=' in the event title and preserves walk-in attendance > 100%.
  const csv = (await lead.exportHealth()).text;
  expect(csv).toContain("'=SUM(A1:A2) Spring Kickoff");
  expect(csv).toContain('150%');
});
