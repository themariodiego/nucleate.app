import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it, vi } from 'vitest';
import { meSchema, taskSchema } from '@nucleate/shared';
import { homeSnapshotSchema } from '@nucleate/shared/home';
import { releases } from '@nucleate/shared/releases';
import type { ChapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import worker from '../index';

const origin = 'https://nucleate.test';
const thursday = '2037-03-26T09:00:00Z';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string, chapter = 'alpha') => `member-demo-${chapter}.${person}`;
const at = (moment: string | number) => {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(moment));
};

async function signedIn(person: string, chapter = person.split('.')[0]) {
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
  const base = `/api/c/${chapter}`;
  const send = (
    path: string,
    body: unknown = {},
    method = 'POST',
    extra: Record<string, string> = {},
  ) => ask(base + path, { method, headers: { ...headers, ...extra }, body: JSON.stringify(body) });
  return {
    headers,
    send,
    get: (path: string, extra: Record<string, string> = {}) =>
      ask(base + path, { headers: { ...headers, ...extra } }),
    home: async (extra: Record<string, string> = {}) => {
      const res = await ask(`${base}/home`, { headers: { ...headers, ...extra } });
      expect(res.status).toBe(200);
      return homeSnapshotSchema.parse(await res.json());
    },
    me: async () => meSchema.parse(await (await ask(`${base}/me`, { headers })).json()).member,
    worked: async (minutes: number, label = 'Draft agenda') => {
      const id = crypto.randomUUID();
      expect((await send('/sessions', { id, label, taskId: null, minutes: null })).status).toBe(
        201,
      );
      at(clock.now().getTime() + minutes * 60_000);
      expect(
        (await send(`/sessions/${id}/end`, { record: { done: `Finished ${label}`, share: false } }))
          .status,
      ).toBe(200);
    },
  };
}

beforeEach(async () => {
  vi.restoreAllMocks();
  at(thursday);
  const reset = await ask('/api/demo/reset', { method: 'POST', headers: seed });
  expect(reset.status).toBe(204);
});

it('returns held tasks, active session, privacy flag, weekly summary, next due task, next event and latest release', async () => {
  const [asta, alma, anton] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
  ];

  // Lead creates two open tasks with due dates plus an earlier draft (must stay hidden).
  const createTask = async (title: string, state: 'open' | 'draft', due: string | null) =>
    taskSchema.parse(
      await (
        await asta.send('/tasks', {
          title,
          why: 'Clear volunteer work.',
          done: 'Confirmed with the team.',
          teamId: null,
          size: 'medium',
          due,
          playbookId: null,
          state,
        })
      ).json(),
    );
  await createTask('Unpublished draft due tomorrow', 'draft', '2037-03-27');
  at('2037-03-26T09:00:01Z');
  const later = await createTask('Book meetup snacks', 'open', '2037-04-05');
  at('2037-03-26T09:00:02Z');
  const sooner = await createTask('Send speaker brief', 'open', '2037-03-29');
  at('2037-03-26T09:00:03Z');
  const doneTask = await createTask('Prepare slides', 'open', '2037-03-28');

  // Alma sets goal to 4h, works 50m (2 XP), finishes doneTask (25 XP), and holds both remaining tasks.
  expect((await alma.send('/sessions/goal', { hours: 4 }, 'PUT')).status).toBe(200);
  await alma.worked(50, 'Outline partner slides');
  expect((await alma.send(`/tasks/${doneTask.id}/claim`)).status).toBe(200);
  expect(
    (
      await alma.send(`/tasks/${doneTask.id}/submit`, {
        note: 'Slides complete.',
        links: ['https://example.com/slides'],
      })
    ).status,
  ).toBe(200);
  expect((await asta.send(`/tasks/${doneTask.id}/approve`)).status).toBe(200);
  expect((await alma.send(`/tasks/${later.id}/claim`)).status).toBe(200);
  expect((await alma.send(`/tasks/${sooner.id}/claim`)).status).toBe(200);

  // Anton starts a visible session; Asta hides working status and starts a hidden session.
  expect(
    (
      await anton.send('/sessions', {
        id: crypto.randomUUID(),
        label: 'Draft outreach copy',
        taskId: null,
        minutes: 25,
      })
    ).status,
  ).toBe(201);
  expect(
    (
      await asta.send(
        '/me',
        {
          name: (await asta.me()).name,
          line: '',
          work: '',
          skills: [],
          wants: [],
          timeZone: null,
          showEmail: false,
          showWorking: false,
        },
        'PUT',
      )
    ).status,
  ).toBe(200);
  expect(
    (
      await asta.send('/sessions', {
        id: crypto.randomUUID(),
        label: 'Private lead budget check',
        taskId: null,
        minutes: 50,
      })
    ).status,
  ).toBe(201);

  const snapshot = await alma.home({ 'X-Expected-Member': idOf('member1') });
  expect(snapshot.memberId).toBe(idOf('member1'));
  expect(snapshot.session).toBeNull();
  expect(snapshot.shown).toBe(true);
  expect(snapshot.heldTasks.map((t) => t.title)).toEqual([
    'Book meetup snacks',
    'Send speaker brief',
  ]);
  // 25 XP (approved medium task) + 5 XP (50 min focus: 1 XP per 10 min) = 30 XP.
  expect(snapshot.week).toEqual({
    xp: 30,
    focusMinutes: 50,
    goalHours: 4,
    tasksDone: 1,
  });
  expect(snapshot.workingNow).toEqual([
    {
      member: { id: idOf('member2'), name: 'Anton Example', photo: null },
      label: 'Draft outreach copy',
    },
  ]);
  expect(snapshot.nextDueTask).toEqual({
    id: sooner.id,
    title: 'Send speaker brief',
    due: '2037-03-29',
    held: true,
  });
  // Demo Alpha has Winter welcome evening (+5 days) before Poster exchange (+12 days).
  expect(snapshot.nextEvent).toMatchObject({
    id: 'alpha-welcome',
    title: 'Winter welcome evening',
  });
  expect(snapshot.latestRelease).toEqual(
    releases[0] ? { version: releases[0].version, title: releases[0].title } : null,
  );

  // When Alma starts a session, Home exposes her active session and never includes her in workingNow.
  const activeId = crypto.randomUUID();
  expect(
    (
      await alma.send('/sessions', {
        id: activeId,
        label: null,
        taskId: sooner.id,
        minutes: 25,
      })
    ).status,
  ).toBe(201);
  const duringSession = await alma.home();
  expect(duringSession.session).toMatchObject({
    id: activeId,
    label: 'Send speaker brief',
    taskId: sooner.id,
    minutes: 25,
    state: 'running',
  });
  expect(duringSession.workingNow.map((w) => w.member.id)).toEqual([idOf('member2')]);

  // Privacy isolation: lead sees only her own 5 XP fast-review credit, never Alma's focus time, goal, or held tasks.
  const leadSnapshot = await asta.home();
  expect(leadSnapshot.shown).toBe(false);
  expect(leadSnapshot.week).toEqual({ xp: 5, focusMinutes: 0, goalHours: 2, tasksDone: 0 });
  expect(leadSnapshot.heldTasks).toEqual([]);
  // Lead holds no due tasks, so falls back to earliest due open board task (`demo-alpha-task-1`).
  expect(leadSnapshot.nextDueTask).toMatchObject({
    id: 'demo-alpha-task-1',
    held: false,
  });

  // Negative weekly XP from a lead correction is preserved cleanly (Anton starts with 25 XP).
  expect(
    (
      await asta.send(
        `/people/${idOf('member2')}/xp-corrections/${crypto.randomUUID()}`,
        { xp: -40, reason: 'Adjusted duplicate credit.' },
        'PUT',
      )
    ).status,
  ).toBe(200);
  expect((await anton.home()).week.xp).toBe(-15);
});

it('handles empty due tasks, empty upcoming events, auth checks, expected-member mismatches and cross-chapter isolation', async () => {
  const [alphaLead, alphaMember] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];

  // Clear due dates and events in Alpha to verify clean null empty states.
  await runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_: ChapterStore, { storage }) => {
    storage.sql.exec('UPDATE tasks SET due = NULL');
    storage.sql.exec('DELETE FROM events');
  });
  const empty = await alphaMember.home();
  expect(empty.nextDueTask).toBeNull();
  expect(empty.nextEvent).toBeNull();
  expect(empty.workingNow).toEqual([]);
  expect(empty.heldTasks).toEqual([]);

  // Signed-out caller receives 401.
  expect((await ask('/api/c/alpha/home', { headers: { Origin: origin } })).status).toBe(401);

  // Mismatched X-Expected-Member receives 412.
  expect((await alphaMember.get('/home', { 'X-Expected-Member': idOf('member2') })).status).toBe(
    412,
  );

  // Cross-chapter access returns 404 identically to a nonexistent chapter.
  const betaAsAlpha = await ask('/api/c/beta/home', { headers: alphaLead.headers });
  const missingAsAlpha = await ask('/api/c/nowhere/home', { headers: alphaLead.headers });
  expect(betaAsAlpha.status).toBe(404);
  expect(missingAsAlpha.status).toBe(404);

  // Paused member is refused access (404).
  expect(
    (await alphaLead.send(`/people/${idOf('member1')}`, { status: 'paused' }, 'PATCH')).status,
  ).toBe(200);
  expect((await alphaMember.get('/home')).status).toBe(404);
});
