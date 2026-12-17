import { runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it, vi } from 'vitest';
import { feedSchema, publicationSchema } from '@nucleate/shared';
import { focusSchema, type StartFocus } from '@nucleate/shared/focus';
import type { ChapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import worker from '../index';

// A focus session is a member's own (story 7.1): the server keeps when it started and how long it
// stood paused, and where it stands follows from those and the server's one clock, which these
// tests set. Nothing here waits.

const origin = 'https://nucleate.test';
const at = '/api/c/alpha/sessions';
const minute = 60_000;
const morning = Date.parse('2037-03-26T09:00:00Z');
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
/** What a session of five minutes or more ends with (story 7.2), here kept to its member. */
const record = { done: 'Sent the email to three partners', share: false };

/** Sets the server's clock to so many minutes after the morning these tests start in. */
const after = (minutes: number) =>
  vi.spyOn(clock, 'now').mockReturnValue(new Date(morning + minutes * minute));

/** A browser signed in as one of Alpha's demo people, and what it asks about its focus. */
async function signedIn(person: string) {
  const door = await ask('/api/demo/session/alpha.' + person, {
    method: 'POST',
    headers: { Origin: origin },
  });
  expect(door.status).toBe(204);
  const headers = {
    Origin: origin,
    Cookie: door.headers.getSetCookie()[0]?.split(';')[0] ?? '',
    'Content-Type': 'application/json',
  };
  const send = (path: string, body: unknown, more: Record<string, string> = {}) =>
    ask(path, { method: 'POST', headers: { ...headers, ...more }, body: JSON.stringify(body) });
  return {
    headers,
    read: (more: Record<string, string> = {}) => ask(at, { headers: { ...headers, ...more } }),
    /** The chapter's feed as this member is told it: each entry's kind and title. */
    feed: async () =>
      feedSchema
        .parse(await (await ask('/api/c/alpha/feed', { headers })).json())
        .items.map((item) => ('subject' in item ? [item.kind, item.subject.title] : [item.kind])),
    publication: (id: string) => ask(`/api/c/alpha/feed/publications/${id}`, { headers }),
    /** The member's focus as the server tells it now. */
    focus: async () => focusSchema.parse(await (await ask(at, { headers })).json()),
    start: (session: Partial<StartFocus> = {}, more?: Record<string, string>) =>
      send(
        at,
        {
          id: crypto.randomUUID(),
          label: 'Draft the partner email',
          taskId: null,
          minutes: 25,
          ...session,
        },
        more,
      ),
    pause: (id: string, more?: Record<string, string>) => send(`${at}/${id}/pause`, {}, more),
    resume: (id: string, more?: Record<string, string>) => send(`${at}/${id}/resume`, {}, more),
    end: (id: string, body: unknown = {}, more?: Record<string, string>) =>
      send(`${at}/${id}/end`, body, more),
    claim: (task: string) => send(`/api/c/alpha/tasks/${task}/claim`, {}),
    minutesPass: (minutes: unknown, token: Record<string, string> = seed, chapter = 'alpha') =>
      send(`/api/demo/c/${chapter}/session-minutes-pass`, { minutes }, token),
  };
}

/** A session that was just started, as the answer to its start tells it. */
async function started(answer: Response) {
  expect(answer.status).toBe(201);
  const { session } = focusSchema.parse(await answer.json());
  if (!session) throw new Error('The start answered no session.');
  return session;
}

/** Alpha's sessions as its store keeps them, oldest first. */
const kept = () =>
  runInDurableObject(env.CHAPTER.getByName('demo-alpha'), (_: ChapterStore, { storage }) =>
    storage.sql
      .exec<{
        id: string;
        member_id: string;
        label: string;
        task_id: string | null;
        minutes: number | null;
        ended_at: number | null;
        worked_seconds: number | null;
        done: string | null;
        shared: number;
      }>(
        'SELECT id, member_id, label, task_id, minutes, ended_at, worked_seconds, done, shared FROM focus_sessions ORDER BY started_at, id',
      )
      .toArray(),
  );

beforeEach(async () => {
  vi.restoreAllMocks();
  const reset = await ask('/api/demo/reset', { method: 'POST', headers: seed });
  expect(reset.status).toBe(204);
  after(0);
});

it('tells a member their own focus: no session at first, and the tasks they hold in progress', async () => {
  const [alma, other] = [await signedIn('member1'), await signedIn('member2')];
  expect(await alma.focus()).toEqual({
    memberId: idOf('member1'),
    session: null,
    tasks: [],
    share: false,
    // Since story 7.3: whether the others see her among who is working now.
    shown: true,
  });

  expect((await alma.claim('demo-task-1')).status).toBe(200);
  const { tasks } = await alma.focus();
  expect(tasks).toHaveLength(1);
  expect(tasks[0]).toMatchObject({ id: 'demo-task-1' });
  expect(tasks[0]?.title).not.toBe('');
  // Another member is offered their own tasks, not hers.
  expect((await other.focus()).tasks).toEqual([]);
});

it('starts a session on the member’s words and counts it by the server’s clock', async () => {
  const alma = await signedIn('member1');
  const id = crypto.randomUUID();
  const session = await started(
    await alma.start({ id, label: '  Draft   the email ', minutes: 50 }),
  );
  expect(session).toEqual({
    id,
    label: 'Draft the email',
    taskId: null,
    minutes: 50,
    state: 'running',
    ms: 0,
  });

  after(10);
  expect((await alma.focus()).session).toMatchObject({ id, state: 'running', ms: 10 * minute });
  expect(await kept()).toEqual([
    {
      id,
      member_id: idOf('member1'),
      label: 'Draft the email',
      task_id: null,
      minutes: 50,
      ended_at: null,
      worked_seconds: null,
      done: null,
      shared: 0,
    },
  ]);
});

it('keeps one session a member: a start sent twice is that session, and a second one is refused with the one that runs', async () => {
  const alma = await signedIn('member1');
  const id = crypto.randomUUID();
  await started(await alma.start({ id }));
  after(5);

  const again = await started(await alma.start({ id }));
  expect(again).toMatchObject({ id, ms: 5 * minute });

  const second = await alma.start({ label: 'Something else', minutes: null });
  expect(second.status).toBe(409);
  expect(focusSchema.parse(await second.json()).session).toMatchObject({ id, minutes: 25 });
  expect(await kept()).toHaveLength(1);

  // Another member starts their own meanwhile: one each.
  const other = await signedIn('member2');
  await started(await other.start());
  expect(await kept()).toHaveLength(2);
});

it('starts a session on a task the member holds, under its title or their own words, and on no other task', async () => {
  const [alma, other] = [await signedIn('member1'), await signedIn('member2')];
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  const [task] = (await alma.focus()).tasks;

  const onTask = await started(await alma.start({ label: null, taskId: 'demo-task-1' }));
  expect(onTask).toMatchObject({ label: task?.title, taskId: 'demo-task-1' });
  expect((await alma.end(onTask.id)).status).toBe(200);

  const inWords = await started(
    await alma.start({ label: 'Call the venue', taskId: 'demo-task-1' }),
  );
  expect(inWords).toMatchObject({ label: 'Call the venue', taskId: 'demo-task-1' });

  // Somebody else's task, an open one and one that is not there: refused, and nothing starts.
  for (const taskId of ['demo-task-1', 'demo-task-2', 'no-such-task']) {
    const refused = await other.start({ label: null, taskId });
    expect(refused.status, taskId).toBe(409);
    expect(focusSchema.parse(await refused.json()).session, taskId).toBeNull();
  }
  expect((await kept()).filter((row) => row.member_id === idOf('member2'))).toEqual([]);
});

it('pauses and resumes: time that stood paused is not counted, and a move the session is not in is refused with where it stands', async () => {
  const alma = await signedIn('member1');
  const { id } = await started(await alma.start({ minutes: 50 }));
  const stands = async (answer: Response, status: number) => {
    expect(answer.status).toBe(status);
    return focusSchema.parse(await answer.json()).session;
  };

  after(10);
  expect(await stands(await alma.resume(id), 409)).toMatchObject({ state: 'running' });
  expect(await stands(await alma.pause(id), 200)).toMatchObject({
    state: 'paused',
    ms: 10 * minute,
  });
  after(40);
  expect(await stands(await alma.pause(id), 409)).toMatchObject({
    state: 'paused',
    ms: 10 * minute,
  });
  expect((await alma.focus()).session).toMatchObject({ state: 'paused', ms: 10 * minute });
  expect(await stands(await alma.resume(id), 200)).toMatchObject({
    state: 'running',
    ms: 10 * minute,
  });

  // A second pause adds to the first: fifteen minutes counted of sixty-five on the clock.
  after(45);
  expect(await stands(await alma.pause(id), 200)).toMatchObject({ ms: 15 * minute });
  after(65);
  expect(await stands(await alma.resume(id), 200)).toMatchObject({
    state: 'running',
    ms: 15 * minute,
  });
  after(70);
  expect((await alma.focus()).session).toMatchObject({ state: 'running', ms: 20 * minute });
});

it('ends a session with the time it counted, and the member can start another', async () => {
  const alma = await signedIn('member1');
  const { id } = await started(await alma.start({ minutes: null }));
  after(10);
  expect((await alma.pause(id)).status).toBe(200);
  after(30);

  const ended = await alma.end(id, { record });
  expect(ended.status).toBe(200);
  expect(focusSchema.parse(await ended.json()).session).toBeNull();
  expect(await kept()).toMatchObject([
    { id, ended_at: morning + 30 * minute, worked_seconds: 10 * 60 },
  ]);
  // It is over: nothing more can be done with it, and a new one starts.
  for (const move of [alma.pause(id), alma.resume(id), alma.end(id)])
    expect((await move).status).toBe(404);
  await started(await alma.start());
});

it('counts a session with a length up to its length and no further: it is complete, and ends with its length', async () => {
  const alma = await signedIn('member1');
  const { id } = await started(await alma.start({ minutes: 25 }));
  after(25);
  expect((await alma.focus()).session).toMatchObject({ state: 'complete', ms: 25 * minute });
  after(600);
  expect((await alma.focus()).session).toMatchObject({ state: 'complete', ms: 25 * minute });
  // The answer alone is refused: the body has the record a session of this length ends with.
  for (const move of [alma.pause(id), alma.resume(id), alma.end(id, { workedMinutes: 20, record })])
    expect((await move).status).toBe(409);

  expect((await alma.end(id, { record })).status).toBe(200);
  expect(await kept()).toMatchObject([{ id, worked_seconds: 25 * 60 }]);
});

it('stops a session with no limit at four hours, and ends it with the member’s own answer alone', async () => {
  const alma = await signedIn('member1');
  const { id } = await started(await alma.start({ minutes: null }));
  after(239);
  expect((await alma.focus()).session).toMatchObject({ state: 'running', ms: 239 * minute });
  // An answer is for a session that was stopped: this one still runs. Its record is as it should be.
  expect((await alma.end(id, { workedMinutes: 90, record })).status).toBe(409);

  after(240);
  expect((await alma.focus()).session).toMatchObject({ state: 'stopped', ms: 240 * minute });
  after(3000);
  expect((await alma.focus()).session).toMatchObject({ state: 'stopped', ms: 240 * minute });
  // Ended with its record and no answer, it is refused for the missing answer and nothing else.
  for (const move of [alma.pause(id), alma.resume(id), alma.end(id, { record })]) {
    const refused = await move;
    expect(refused.status).toBe(409);
    expect(focusSchema.parse(await refused.json()).session).toMatchObject({ state: 'stopped' });
  }
  // Until it is answered it is the member's one session.
  expect((await alma.start()).status).toBe(409);

  expect((await alma.end(id, { workedMinutes: 90, record })).status).toBe(200);
  expect(await kept()).toMatchObject([
    { id, ended_at: morning + 3000 * minute, worked_seconds: 90 * 60 },
  ]);
  expect((await alma.focus()).session).toBeNull();
});

it('keeps a session of five minutes or more with its line, as its member’s own unless they share it', async () => {
  const [alma, other] = [await signedIn('member1'), await signedIn('member2')];
  const before = await other.feed();
  const { id } = await started(await alma.start({ minutes: null }));
  after(5);
  // A session that is recorded ends with its line and the choice, and no other way.
  const refused = await alma.end(id);
  expect(refused.status).toBe(409);
  expect(focusSchema.parse(await refused.json()).session).toMatchObject({ id, ms: 5 * minute });
  expect((await alma.end(id, { record: { ...record, done: '  Sent   the email ' } })).status).toBe(
    200,
  );
  expect(await kept()).toMatchObject([
    { id, worked_seconds: 5 * 60, done: 'Sent the email', shared: 0 },
  ]);
  // Nobody else is told: the feed is as it was, and no publication answers for the session.
  expect(await other.feed()).toEqual(before);
  for (const person of [alma, other])
    expect((await person.publication(`session-${id}`)).status).toBe(404);
});

it('tells the chapter’s feed of a session its member shares: the line, what it was on and how long', async () => {
  const [alma, other] = [await signedIn('member1'), await signedIn('member2')];
  const sessions = async () => (await other.feed()).filter(([kind]) => kind === 'session').length;
  const before = await sessions();
  const { id } = await started(await alma.start({ label: 'Invite the partners', minutes: 50 }));
  after(50);
  const shared = { done: 'Sent the invitations', share: true };
  expect((await alma.end(id, { record: shared })).status).toBe(200);
  expect(await kept()).toMatchObject([{ id, done: 'Sent the invitations', shared: 1 }]);

  expect((await other.feed())[0]).toEqual(['session', 'Sent the invitations']);
  const told = await other.publication(`session-${id}`);
  expect(publicationSchema.parse(await told.json())).toMatchObject({
    kind: 'session',
    title: 'Sent the invitations',
    body: 'Invite the partners',
    minutes: 50,
    at: new Date(morning + 50 * minute).toISOString(),
    by: { id: idOf('member1') },
  });
  // A session's own id is no publication, and the end sent again is no second one.
  expect((await other.publication(id)).status).toBe(404);
  expect((await alma.end(id, { record: shared })).status).toBe(404);
  expect(await sessions()).toBe(before + 1);
});

it('does not record a session under five minutes: nothing of it is kept, shared or asked', async () => {
  const [alma, other] = [await signedIn('member1'), await signedIn('member2')];
  const before = await other.feed();
  const { id } = await started(await alma.start({ minutes: null }));
  after(4.99);
  // A record is for a session that is recorded: this one is not yet.
  expect((await alma.end(id, { record: { ...record, share: true } })).status).toBe(409);
  const ended = await alma.end(id);
  expect(ended.status).toBe(200);
  expect(focusSchema.parse(await ended.json()).session).toBeNull();
  expect(await kept()).toEqual([]);
  expect(await other.feed()).toEqual(before);

  // Time that stood paused is not worked: nine minutes on the clock, four of them counted.
  const second = await started(await alma.start());
  after(9);
  expect((await alma.pause(second.id)).status).toBe(200);
  after(14);
  expect((await alma.end(second.id)).status).toBe(200);
  expect(await kept()).toEqual([]);
});

it('ends a stopped session by its member’s answer: no time is not recorded, a quarter of an hour is', async () => {
  const alma = await signedIn('member1');
  const first = await started(await alma.start({ minutes: null }));
  after(240);
  expect((await alma.end(first.id, { workedMinutes: 0, record })).status).toBe(409);
  expect((await alma.end(first.id, { workedMinutes: 15 })).status).toBe(409);
  expect((await alma.end(first.id, { workedMinutes: 0 })).status).toBe(200);
  expect(await kept()).toEqual([]);

  const second = await started(await alma.start({ minutes: null }));
  after(480);
  expect((await alma.end(second.id, { workedMinutes: 15, record })).status).toBe(200);
  expect(await kept()).toMatchObject([{ id: second.id, worked_seconds: 15 * 60 }]);
});

it('remembers each member’s last choice to share: not shared at first, then as their last recorded session ended', async () => {
  const [alma, other] = [await signedIn('member1'), await signedIn('member2')];
  /** A session of `minutes` that Alma ends, sharing or not; with no choice it is under five minutes. */
  const ended = async (from: number, minutes: number, share?: boolean) => {
    after(from);
    const { id } = await started(await alma.start());
    after(from + minutes);
    const body = share === undefined ? {} : { record: { ...record, share } };
    return focusSchema.parse(await (await alma.end(id, body)).json()).share;
  };
  expect((await alma.focus()).share).toBe(false);
  expect(await ended(0, 10, true)).toBe(true);
  // A session that is not recorded asks no choice, and changes none.
  expect(await ended(20, 4)).toBe(true);
  expect((await other.focus()).share).toBe(false);
  expect(await ended(30, 10, false)).toBe(false);
  // It is told with a session that runs, too: the page offers it when that session ends.
  after(50);
  expect(focusSchema.parse(await (await alma.start()).json())).toMatchObject({ share: false });
});

it('leaves a paused session paused however long it is left', async () => {
  const alma = await signedIn('member1');
  const { id } = await started(await alma.start({ minutes: null }));
  after(10);
  expect((await alma.pause(id)).status).toBe(200);
  after(10_000);
  expect((await alma.focus()).session).toMatchObject({ state: 'paused', ms: 10 * minute });
});

it('is each member’s own: nobody else reads, pauses, resumes or ends a session, a lead included', async () => {
  const [alma, other, lead] = [
    await signedIn('member1'),
    await signedIn('member2'),
    await signedIn('lead'),
  ];
  const { id } = await started(await alma.start());
  after(5);
  for (const person of [other, lead]) {
    expect((await person.focus()).session).toBeNull();
    for (const move of [person.pause(id), person.resume(id), person.end(id)])
      expect((await move).status).toBe(404);
  }
  expect((await alma.focus()).session).toMatchObject({ id, state: 'running', ms: 5 * minute });
});

it('answers a tab that was opened as another member 412, and changes nothing', async () => {
  const alma = await signedIn('member1');
  const asOther = { 'X-Expected-Member': idOf('member2') };
  const asHerself = { 'X-Expected-Member': idOf('member1') };
  expect((await alma.read(asOther)).status).toBe(412);
  expect((await alma.start({}, asOther)).status).toBe(412);
  expect(await kept()).toEqual([]);

  const { id } = await started(await alma.start({}, asHerself));
  expect((await alma.read(asHerself)).status).toBe(200);
  for (const move of [alma.pause(id, asOther), alma.resume(id, asOther), alma.end(id, {}, asOther)])
    expect((await move).status).toBe(412);
  expect((await alma.focus()).session).toMatchObject({ id, state: 'running' });
  expect((await alma.pause(id, asHerself)).status).toBe(200);
});

it('refuses what is no start and no end with 400, an id of no session with 404, and anybody signed out with 401', async () => {
  const alma = await signedIn('member1');
  for (const body of [
    { label: null, taskId: null },
    { label: '   ' },
    { minutes: 30 },
    { id: 'not-a-uuid' },
    { memberId: idOf('member2') },
    { startedAt: 0 },
  ])
    expect((await alma.start(body as Partial<StartFocus>)).status, JSON.stringify(body)).toBe(400);
  expect(await kept()).toEqual([]);

  const { id } = await started(await alma.start());
  for (const body of [
    { workedMinutes: 241 },
    { workedMinutes: -1 },
    { workedSeconds: 60 },
    { record: { done: '  ', share: false } },
    { record: { done: 'Sent the email' } },
    { done: 'Sent the email', share: true },
  ])
    expect((await alma.end(id, body)).status, JSON.stringify(body)).toBe(400);
  expect((await alma.end(crypto.randomUUID())).status).toBe(404);
  expect((await alma.pause('x'.repeat(65))).status).toBe(404);

  const signedOut = { Origin: origin, 'Content-Type': 'application/json' };
  expect((await ask(at, { headers: signedOut })).status).toBe(401);
  for (const path of [at, `${at}/${id}/pause`, `${at}/${id}/resume`, `${at}/${id}/end`])
    expect((await ask(path, { method: 'POST', headers: signedOut, body: '{}' })).status, path).toBe(
      401,
    );
  expect((await alma.focus()).session).toMatchObject({ id, state: 'running' });
});

it('forgets a removed member’s sessions, the one that runs and those that ended', async () => {
  const [alma, other, lead] = [
    await signedIn('member1'),
    await signedIn('member2'),
    await signedIn('lead'),
  ];
  const first = await started(await alma.start());
  after(10);
  expect((await alma.end(first.id, { record: { ...record, share: true } })).status).toBe(200);
  await started(await alma.start());
  const theirs = await started(await other.start());

  const removed = await ask(`/api/c/alpha/people/${idOf('member1')}`, {
    method: 'PATCH',
    headers: lead.headers,
    body: JSON.stringify({ status: 'removed' }),
  });
  expect(removed.status).toBe(200);
  expect((await kept()).map((row) => row.id)).toEqual([theirs.id]);
  // What she shared stays the chapter's news, as her line; how long she worked went with her.
  const left = publicationSchema.parse(
    await (await other.publication(`session-${first.id}`)).json(),
  );
  expect(left).toMatchObject({ title: record.done, body: 'Draft the partner email' });
  expect(left).not.toHaveProperty('minutes');
  // Its id stays taken by what it published: nobody starts a session under it.
  expect((await other.end(theirs.id)).status).toBe(200);
  expect((await other.start({ id: first.id })).status).toBe(409);
  expect((await other.focus()).session).toBeNull();
});

it('lets minutes pass for the caller’s own session in the local app, with the seed token alone', async () => {
  const [alma, other] = [await signedIn('member1'), await signedIn('member2')];
  const { id } = await started(await alma.start({ minutes: 50 }));
  await started(await other.start({ minutes: 50 }));

  expect((await alma.minutesPass(20)).status).toBe(204);
  expect((await alma.focus()).session).toMatchObject({ state: 'running', ms: 20 * minute });
  expect((await other.focus()).session).toMatchObject({ state: 'running', ms: 0 });

  // Time passes for a paused session too: it stays where it stood.
  expect((await alma.pause(id)).status).toBe(200);
  expect((await alma.minutesPass(100)).status).toBe(204);
  expect((await alma.focus()).session).toMatchObject({ state: 'paused', ms: 20 * minute });
  expect((await alma.resume(id)).status).toBe(200);
  expect((await alma.minutesPass(30)).status).toBe(204);
  expect((await alma.focus()).session).toMatchObject({ state: 'complete', ms: 50 * minute });

  for (const minutes of [0, -5, 1.5, 1441, '20', undefined])
    expect((await alma.minutesPass(minutes)).status, String(minutes)).toBe(400);
  expect((await alma.minutesPass(20, {})).status).toBe(401);
  expect((await alma.minutesPass(20, { Authorization: 'Bearer wrong' })).status).toBe(401);
  // A member of Alpha has no say in Beta, and somebody with no session has none to age.
  expect((await alma.minutesPass(20, seed, 'beta')).status).toBe(404);
  const lead = await signedIn('lead');
  expect((await lead.minutesPass(20)).status).toBe(404);
});
