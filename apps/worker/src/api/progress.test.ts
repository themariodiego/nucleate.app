import { env } from 'cloudflare:workers';
import { beforeEach, expect, it, vi } from 'vitest';
import { taskSchema } from '@nucleate/shared';
import { progressSchema } from '@nucleate/shared/progress';
import { clock } from '../clock';
import worker from '../index';

// A member's own level, streak and milestones (story 8.3), at `GET /api/c/:chapter/progress`.
// The clock is the server's one clock, which these tests set: Alpha is on UTC with weeks from
// Monday until a test says otherwise, and Thursday 26 March 2037 is in the week of 23 March.

const origin = 'https://nucleate.test';
const minute = 60_000;
const thursday = '2037-03-26T09:00:00Z';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
const [alma, asta] = [idOf('member1'), idOf('lead')];
const at = (moment: string | number) => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(moment));
};

/** A browser signed in as one of Alpha's demo people. */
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
  const send = async (path: string, body: unknown, method = 'POST') => {
    const answer = await ask('/api/c/alpha' + path, {
      method,
      headers,
      body: JSON.stringify(body),
    });
    expect(answer.status, `${method} ${path}`).toBeLessThan(300);
    return answer;
  };
  const get = (path: string, more: Record<string, string> = {}) =>
    ask('/api/c/alpha' + path, { headers: { ...headers, ...more } });
  return {
    send,
    get,
    progress: async () => progressSchema.parse(await (await get('/progress')).json()),
    /** A session of so many minutes, started now by the server's clock and recorded at its end. */
    async session(minutes: number) {
      const id = crypto.randomUUID();
      await send('/sessions', {
        id,
        label: 'Draft the partner email',
        taskId: null,
        minutes: null,
      });
      at(clock.now().getTime() + minutes * minute);
      await send(`/sessions/${id}/end`, { record: { done: 'Drafted it', share: false } });
    },
  };
}
type Reader = Awaited<ReturnType<typeof signedIn>>;

/** A task the lead publishes, the member does and hands in, and the lead approves. */
async function approved(lead: Reader, member: Reader, title: string) {
  const task = { title, why: 'It matters.', done: 'It is done.', teamId: null, due: null };
  const written = await lead.send('/tasks', {
    ...{ ...task, size: 'small', playbookId: null, state: 'open' },
  });
  const { id } = taskSchema.parse(await written.json());
  await member.send(`/tasks/${id}/claim`, {});
  await member.send(`/tasks/${id}/submit`, { note: 'Done.', links: ['https://example.com/done'] });
  await lead.send(`/tasks/${id}/approve`, {});
}

beforeEach(async () => {
  vi.restoreAllMocks();
  at(thursday);
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
});

it('tells a member all their XP, their approved tasks and the milestones earlier stories record', async () => {
  const [lead, one] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  expect(await one.progress()).toEqual({
    memberId: alma,
    xp: 0,
    tasks: 0,
    streak: { weeks: 0, thisWeek: false },
    milestones: [],
  });

  await approved(lead, one, 'Bring the name tags');
  await one.session(60);
  await lead.send(
    `/people/${alma}/xp-corrections/${crypto.randomUUID()}`,
    {
      xp: -20,
      reason: 'Counted twice',
    },
    'PUT',
  );
  // A small task's 10 XP, an hour of focus time's 6, less the lead's 20: all of it, under nought.
  expect(await one.progress()).toMatchObject({ xp: -4, tasks: 1, milestones: ['first-task'] });

  for (let more = 2; more <= 9; more += 1) await approved(lead, one, `Task ${more}`);
  expect(await one.progress()).toMatchObject({ tasks: 9, milestones: ['first-task'] });
  await approved(lead, one, 'Task 10');
  expect(await one.progress()).toMatchObject({
    tasks: 10,
    milestones: ['first-task', 'ten-tasks'],
  });
});

it('counts a first playbook for whoever published its first version, also once it is revised', async () => {
  const [aksel, lead] = [await signedIn('alpha.coordinator'), await signedIn('alpha.lead')];
  // The demo playbook Aksel keeps was written by nobody who is told so: keeping one is no writing.
  expect((await aksel.progress()).milestones).toEqual([]);
  const id = crypto.randomUUID();
  const content = {
    title: 'Run the sign-up desk',
    category: 'Events',
    purpose: 'Welcome guests as they arrive.',
    body: '## Before the doors open\nPrint the list.',
  };
  await aksel.send('/playbooks', { id, content });
  expect((await aksel.progress()).milestones).toEqual(['first-playbook']);
  // Asta revises it: its first version is Aksel's still, and the second earns her nothing.
  await lead.send(
    `/playbooks/${id}`,
    { base: 1, content: { ...content, purpose: 'Greet.' } },
    'PUT',
  );
  expect((await aksel.progress()).milestones).toEqual(['first-playbook']);
  expect((await lead.progress()).milestones).toEqual([]);
});

it('keeps a streak for each of the chapter’s weeks with an approved task or a session of 25 minutes', async () => {
  const [lead, one] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  // Two weeks ago, a task approved; last week, a session of 25 minutes.
  at('2037-03-10T10:00:00Z');
  await approved(lead, one, 'Bring the name tags');
  at('2037-03-17T10:00:00Z');
  await one.session(25);
  at(thursday);
  // This week has nothing yet and is not missed before it ends.
  expect((await one.progress()).streak).toEqual({ weeks: 2, thisWeek: false });

  // A session under 25 minutes does not count; one of 25 does.
  await one.session(24);
  expect((await one.progress()).streak).toEqual({ weeks: 2, thisWeek: false });
  await one.session(25);
  expect((await one.progress()).streak).toEqual({ weeks: 3, thisWeek: true });

  // A week missed: nought, and the next week that counts starts again from one.
  at('2037-04-09T09:00:00Z');
  expect((await one.progress()).streak).toEqual({ weeks: 0, thisWeek: false });
  await one.session(30);
  expect((await one.progress()).streak).toEqual({ weeks: 1, thisWeek: true });
});

it('reads a week as the chapter does, from its first day and by its clock, and a session by its start', async () => {
  const [lead, one] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  // Started late on Sunday by UTC, which is early on Monday in Copenhagen.
  at('2037-03-22T23:30:00Z');
  await one.session(30);
  at(thursday);
  expect((await one.progress()).streak).toEqual({ weeks: 1, thisWeek: false });
  await lead.send('/settings', { timeZone: 'Europe/Copenhagen' }, 'PATCH');
  expect((await one.progress()).streak).toEqual({ weeks: 1, thisWeek: true });
  // Weeks from Thursday: the session is last week's again.
  await lead.send('/settings', { weekStart: 'thursday' }, 'PATCH');
  expect((await one.progress()).streak).toEqual({ weeks: 1, thisWeek: false });
});

it('tells nobody else a member’s progress: what a lead and another member read is the same before and after her focus time', async () => {
  const [lead, agnes, one] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member3'),
    await signedIn('alpha.member1'),
  ];
  const paths = ['/progress', '/people', `/people/${alma}`, '/rank', '/feed', '/sessions/working'];
  const everything = async () =>
    Promise.all(
      [lead, agnes].flatMap((reader) =>
        paths.map(async (path) => `${path} ${await (await reader.get(path)).text()}`),
      ),
    );
  const before = await everything();
  const own = await one.progress();

  // An hour of focus, which is 6 XP and a week of a streak, in two sessions, neither shared.
  await one.session(35);
  await one.session(25);
  expect(await one.progress()).toEqual({
    ...own,
    xp: own.xp + 6,
    streak: { weeks: 1, thisWeek: true },
  });

  at(thursday);
  expect(await everything()).toEqual(before);
  // The address names nobody: a lead who asks is told her own progress.
  expect((await lead.progress()).memberId).toBe(asta);
});

it('answers only the member the tab was opened as', async () => {
  const one = await signedIn('alpha.member1');
  expect((await one.get('/progress', { 'X-Expected-Member': asta })).status).toBe(412);
  expect((await one.get('/progress', { 'X-Expected-Member': alma })).status).toBe(200);
});
