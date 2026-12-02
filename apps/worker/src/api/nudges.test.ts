import {
  publicationSchema,
  notificationsSchema,
  tasksSchema,
  type NewTask,
} from '@nucleate/shared';
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ChapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import worker from '../index';

// The nudges of story 3.7, as the chapter's store writes them at its own alarm: what is due at a
// chosen moment is written, once, and the store wakes next when anything will be due. The clock is
// the server's one clock, which these tests set; the alarm is run by the test helper at that moment.
// Workerd clamps a past alarm to real time. 2093 keeps its alarm in the future and has 2026’s calendar.
const origin = 'https://nucleate.test';
const seed = { Authorization: `Bearer ${env.SEED_TOKEN}` };
type Asked = Omit<RequestInit, 'headers'> & { headers?: Record<string, string> };

const ask = (path: string, { headers, ...init }: Asked = {}) =>
  worker.fetch(
    new Request(origin + path, { ...init, headers: { Origin: origin, ...headers } }),
    env,
  );
const cookieOf = (answer: Response) => (answer.headers.get('Set-Cookie') ?? '').split(';')[0] ?? '';

const clear: NewTask = {
  title: 'Book a room for the spring meetup',
  why: 'Without a room there is no meetup.',
  done: 'A room for 40 people is booked for 12 March.',
  teamId: null,
  size: 'medium',
  due: null,
  playbookId: null,
  state: 'open',
};
const alpha = {
  lead: 'member-demo-alpha.lead',
  coordinator: 'member-demo-alpha.coordinator',
  member1: 'member-demo-alpha.member1',
};

/** A browser signed in through the demo door, and what it asks of a chapter. */
async function signedIn(person: string, chapter = person.split('.')[0]) {
  const door = await ask(`/api/demo/session/${person}`, { method: 'POST' });
  const headers = { Cookie: cookieOf(door) };
  const at = `/api/c/${chapter}`;
  const send = (path: string, method: string, body?: unknown) =>
    ask(at + path, { method, headers, ...(body !== undefined && { body: JSON.stringify(body) }) });
  return {
    headers,
    task: async (id: string) =>
      tasksSchema
        .parse(await (await ask(`${at}/tasks`, { headers })).json())
        .tasks.find((one) => one.id === id),
    write: async (task: Partial<NewTask> = {}) => {
      const written = await send('/tasks', 'POST', { ...clear, ...task });
      expect(written.status).toBe(201);
      return (await written.json<{ id: string }>()).id;
    },
    claim: (id: string) => send(`/tasks/${id}/claim`, 'POST', {}),
    giveBack: (id: string) => send(`/tasks/${id}/give-back`, 'POST', { reason: 'No time.' }),
    submit: (id: string) =>
      send(`/tasks/${id}/submit`, 'POST', { note: 'Done.', links: ['https://example.com/room'] }),
    comment: (id: string, body: string) => send(`/tasks/${id}/comments`, 'POST', { body }),
    stillOnIt: (id: string) => send(`/tasks/${id}/still-on-it`, 'POST'),
    snooze: (id: string) => send(`/tasks/${id}/snooze`, 'POST'),
    settings: (change: unknown) => send('/settings', 'PATCH', change),
    /** The kinds this person has been told, newest first, with the task each names, and "over" where a question no longer stands. */
    told: async () => {
      const answer = await ask(`${at}/notifications`, { headers });
      return notificationsSchema
        .parse(await answer.json())
        .notifications.map((n) =>
          'subject' in n ? n.kind : `${n.kind} ${n.task.id}${n.over ? ' over' : ''}`,
        );
    },
    /** Days pass in the chapter, as the local app's tests ask it, with the seed token. */
    daysPass: (days: unknown, token: Record<string, string> = seed, where = chapter) =>
      ask(`/api/demo/c/${where}/days-pass`, {
        method: 'POST',
        headers: { ...headers, ...token },
        body: JSON.stringify({ days }),
      }),
  };
}

const store = () => env.CHAPTER.getByName('demo-alpha');
/**
 * Sets the server's clock and runs Alpha's alarm as the runtime would at that moment: whether one
 * was set. The helper runs the alarm whatever it was set for, so a wake before its time is a store
 * woken early, which must write nothing and set the alarm again.
 */
async function wakeAt(moment: string) {
  vi.spyOn(clock, 'now').mockReturnValue(new Date(moment));
  return runDurableObjectAlarm(store());
}
/** When Alpha's store is set to wake next, or null. */
const alarmAt = () =>
  runInDurableObject(store(), async (_: ChapterStore, { storage }) => {
    const at = await storage.getAlarm();
    return at === null ? null : new Date(at).toISOString();
  });
/** The events a task's history keeps, in order, by kind and whose. */
const eventsOf = (taskId: string) =>
  runInDurableObject(store(), (_: ChapterStore, { storage }) =>
    storage.sql
      .exec<{ kind: string; member_id: string }>(
        'SELECT kind, member_id FROM task_events WHERE task_id = ? ORDER BY rowid',
        taskId,
      )
      .toArray()
      .map(({ kind, member_id }) => `${kind} ${member_id}`),
  );
/** The nudges Alpha's store keeps, with the chapter's day each is for. */
const nudgesKept = () =>
  runInDurableObject(store(), (_: ChapterStore, { storage }) =>
    storage.sql
      .exec<{ kind: string; day: string | null }>(
        "SELECT kind, day FROM notifications WHERE kind IN ('due-soon', 'due-today', 'quiet', 'returned') ORDER BY rowid",
      )
      .toArray(),
  );

beforeEach(async () => {
  await env.DIRECTORY.exec('DELETE FROM sessions');
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-01T06:00:00Z'));
  expect((await ask('/api/demo/reset', { method: 'POST', headers: seed })).status).toBe(204);
  // These tests assert the exact wake for task nudges. Members who opt out of the weekly
  // digest have no competing Monday alarm. The mail suite exercises both together.
  const chapter = env.CHAPTER.getByName('demo-alpha');
  // The seeded event signup has its own durable reminder. Release it before checking task-only wakes.
  await chapter.signup('demo-alpha.coordinator', 'alpha-welcome', alpha.coordinator, false);
  for (const person of await chapter.listMembers()) {
    await chapter.changeMailPreference(person.userId, 'digest', false);
  }
});
afterEach(() => {
  vi.restoreAllMocks();
});

it('nudges the holder two days before the due date and on the day, at the chapter’s morning by its own clock, once each, and nobody else', async () => {
  const [asta, alma, aksel] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member1'),
    await signedIn('alpha.coordinator'),
  ];
  // Nine in Copenhagen is eight in UTC, in December.
  expect((await asta.settings({ timeZone: 'Europe/Copenhagen' })).status).toBe(200);
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-01T07:00:00Z'));
  const id = await asta.write({ due: '2093-12-03' });
  // Nothing is held: nothing to wake for.
  expect(await alarmAt()).toBeNull();
  expect((await alma.claim(id)).status).toBe(200);
  // Held before the morning: told nothing yet, and the store wakes at the morning.
  expect(await alma.told()).toEqual([]);
  expect(await alarmAt()).toBe('2093-12-01T08:00:00.000Z');

  expect(await wakeAt('2093-12-01T08:00:00Z')).toBe(true);
  expect(await alma.told()).toEqual([`due-soon ${id}`]);
  // Next: the morning of the due day, which comes before the week of quiet.
  expect(await alarmAt()).toBe('2093-12-03T08:00:00.000Z');
  // Woken again the same day, by whatever: nothing twice.
  await runInDurableObject(store(), (chapter: ChapterStore) => {
    return chapter.alarm();
  });
  expect(await alma.told()).toEqual([`due-soon ${id}`]);

  // Woken early, nothing; at the morning, the second nudge.
  await runInDurableObject(store(), (chapter: ChapterStore, { storage }) =>
    storage.setAlarm(Date.parse('2093-12-03T07:59:00Z')).then(() => chapter),
  );
  expect(await wakeAt('2093-12-03T07:59:00Z')).toBe(true);
  expect(await alma.told()).toEqual([`due-soon ${id}`]);
  expect(await alarmAt()).toBe('2093-12-03T08:00:00.000Z');
  expect(await wakeAt('2093-12-03T08:00:00Z')).toBe(true);
  expect(await alma.told()).toEqual([`due-today ${id}`, `due-soon ${id}`]);
  // Each is for a day of the chapter's calendar, and for the holder alone.
  expect(await nudgesKept()).toEqual([
    { kind: 'due-soon', day: '2093-12-01' },
    { kind: 'due-today', day: '2093-12-03' },
  ]);
  expect(await asta.told()).toEqual([]);
  expect(await aksel.told()).toEqual([]);
  // Next: a week after the claim.
  expect(await alarmAt()).toBe('2093-12-08T07:00:00.000Z');
});

it('nudges a task first held after the morning at once, on its due day, and never a task that is open or in review', async () => {
  const [asta, alma] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  // A chapter with no zone saved is on UTC: its morning is nine UTC.
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-03T12:00:00Z'));
  const today = await asta.write({ due: '2093-12-03' });
  // Due the same day, held by nobody: no nudge about it, to anybody.
  await asta.write({ due: '2093-12-03' });
  expect((await alma.claim(today)).status).toBe(200);
  expect(await alma.told()).toEqual([`due-today ${today}`]);
  expect(await wakeAt('2093-12-03T12:01:00Z')).toBe(true);
  expect(await alma.told()).toEqual([`due-today ${today}`]);
  // Handed in, the task waits on its reviewer: a week on, no question for the holder.
  expect((await alma.submit(today)).status).toBe(200);
  expect(await alarmAt()).toBeNull();
  expect(await wakeAt('2093-12-11T09:00:00Z')).toBe(false);
  expect(await alma.told()).toEqual([`due-today ${today}`]);
});

it('asks the holder whether they are still on a task after a week in which nothing happened to it, and not while anything does', async () => {
  const [alma, aksel] = [await signedIn('alpha.member1'), await signedIn('alpha.coordinator')];
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-01T09:00:00Z'));
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  expect(await alarmAt()).toBe('2093-12-08T09:00:00.000Z');
  // A comment is activity: the week starts anew from it.
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-05T09:00:00Z'));
  expect((await aksel.comment('demo-task-1', 'How is it going?')).status).toBe(201);
  expect(await alarmAt()).toBe('2093-12-12T09:00:00.000Z');
  expect(await wakeAt('2093-12-08T09:00:00Z')).toBe(true);
  expect(await alma.told()).toEqual([]);
  expect(await alma.task('demo-task-1')).toMatchObject({ asked: null, snoozedUntil: null });

  expect(await wakeAt('2093-12-12T09:00:00Z')).toBe(true);
  expect(await alma.told()).toEqual(['quiet demo-task-1']);
  expect(await alma.task('demo-task-1')).toMatchObject({ asked: '2093-12-12T09:00:00.000Z' });
  // Three days to answer: the store wakes then.
  expect(await alarmAt()).toBe('2093-12-15T09:00:00.000Z');
  // Asked again the same day, nothing twice.
  await runInDurableObject(store(), (chapter: ChapterStore) => {
    return chapter.alarm();
  });
  expect(await alma.told()).toEqual(['quiet demo-task-1']);
  expect(await aksel.told()).toEqual([]);
});

it('keeps a task whose holder says they are still on it: one event under their name, the question answered and the week anew; 403 for anybody else, 409 without a question', async () => {
  const [alma, anton, asta] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.lead'),
  ];
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-01T09:00:00Z'));
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  // Nobody asked yet: nothing to answer.
  const early = await alma.stillOnIt('demo-task-1');
  expect([early.status, await early.json()]).toEqual([409, { refused: 'moved' }]);
  expect(await wakeAt('2093-12-08T09:00:00Z')).toBe(true);
  // Not theirs to answer, 403 before anything is written; a lead's neither.
  expect((await anton.stillOnIt('demo-task-1')).status).toBe(403);
  expect((await asta.stillOnIt('demo-task-1')).status).toBe(403);
  expect((await alma.stillOnIt('no-such-task')).status).toBe(404);

  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-09T10:00:00Z'));
  const kept = await alma.stillOnIt('demo-task-1');
  expect(kept.status).toBe(200);
  expect(await kept.json()).toMatchObject({ state: 'in progress', asked: null });
  // Answered, the question on Home is marked over, and stays listed.
  expect(await alma.told()).toEqual(['quiet demo-task-1 over']);
  expect(await eventsOf('demo-task-1')).toEqual([
    `claimed ${alpha.member1}`,
    `still-on-it ${alpha.member1}`,
  ]);
  // Answered, there is nothing to answer again; and the week starts from the answer.
  expect((await alma.stillOnIt('demo-task-1')).status).toBe(409);
  expect(await alarmAt()).toBe('2093-12-16T10:00:00.000Z');
  // Woken early, nothing: the task stays, and the alarm stands where it was.
  expect(await wakeAt('2093-12-11T09:00:00Z')).toBe(true);
  expect(await alma.task('demo-task-1')).toMatchObject({ state: 'in progress' });
  expect(await alarmAt()).toBe('2093-12-16T10:00:00.000Z');
  expect(await wakeAt('2093-12-16T10:00:00Z')).toBe(true);
  expect(await alma.told()).toEqual(['quiet demo-task-1', 'quiet demo-task-1 over']);
});

it('returns a task to Open three days after an unanswered question, with an event the activity shows and its coordinator told by the rule of answer A7, and tells the open tabs', async () => {
  const [alma, aksel, asta] = [
    await signedIn('alpha.member1'),
    await signedIn('alpha.coordinator'),
    await signedIn('alpha.lead'),
  ];
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-01T09:00:00Z'));
  // Events' task, whose team coordinator is Aksel; and one of the first three, with no team and
  // no publisher, whose coordinator by the rule is a lead.
  expect((await alma.claim('demo-alpha-task-1')).status).toBe(200);
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  expect(await wakeAt('2093-12-08T09:00:00Z')).toBe(true);
  expect(await alma.told()).toEqual(['quiet demo-alpha-task-1', 'quiet demo-task-1']);
  expect(await wakeAt('2093-12-11T08:59:00Z')).toBe(true);
  expect(await alma.task('demo-task-1')).toMatchObject({ state: 'in progress' });

  const tab = await ask('/api/c/alpha/live', {
    headers: { ...alma.headers, Upgrade: 'websocket' },
  });
  const socket = tab.webSocket;
  if (!socket) throw new Error('The live route opened no websocket.');
  socket.accept();
  const heard = new Promise<string>((resolve) => {
    socket.addEventListener('message', (event) => {
      resolve(String(event.data));
    });
  });
  expect(await wakeAt('2093-12-11T09:00:00Z')).toBe(true);
  expect(await heard).toBe('tasks.changed');
  for (const id of ['demo-alpha-task-1', 'demo-task-1']) {
    expect(await alma.task(id)).toMatchObject({
      state: 'open',
      holder: null,
      givenBack: null,
      asked: null,
      snoozedUntil: null,
    });
    expect(await eventsOf(id)).toEqual([`claimed ${alpha.member1}`, `returned ${alpha.member1}`]);
  }
  expect(await aksel.told()).toEqual(['returned demo-alpha-task-1']);
  expect(await asta.told()).toEqual(['returned demo-task-1']);
  // The holder is told too, and the questions no longer stand.
  expect(await alma.told()).toEqual([
    'unanswered demo-alpha-task-1',
    'unanswered demo-task-1',
    'quiet demo-alpha-task-1 over',
    'quiet demo-task-1 over',
  ]);
  expect(await alarmAt()).toBeNull();
  // Open again, nobody may answer for it.
  expect((await alma.stillOnIt('demo-task-1')).status).toBe(403);
});

it('snoozes the nudges once for each hold: nothing for a day, then the question again; a second snooze is refused, and a new hold allows one', async () => {
  const [alma, anton] = [await signedIn('alpha.member1'), await signedIn('alpha.member2')];
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-01T09:00:00Z'));
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  // Nothing to snooze before the question, and nobody else's to snooze after it.
  const early = await alma.snooze('demo-task-1');
  expect([early.status, await early.json()]).toEqual([409, { refused: 'moved' }]);
  expect(await wakeAt('2093-12-08T09:00:00Z')).toBe(true);
  expect((await anton.snooze('demo-task-1')).status).toBe(403);

  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-08T10:00:00Z'));
  const snoozed = await alma.snooze('demo-task-1');
  expect(snoozed.status).toBe(200);
  expect(await snoozed.json()).toMatchObject({
    asked: null,
    snoozedUntil: '2093-12-09T10:00:00.000Z',
  });
  const again = await alma.snooze('demo-task-1');
  expect([again.status, await again.json()]).toEqual([409, { refused: 'snoozed' }]);
  // No question while the snooze lasts, and no return either; the store wakes when it ends.
  expect(await alarmAt()).toBe('2093-12-09T10:00:00.000Z');
  expect(await wakeAt('2093-12-09T09:59:00Z')).toBe(true);
  expect(await alma.told()).toEqual(['quiet demo-task-1 over']);
  expect(await wakeAt('2093-12-09T10:00:00Z')).toBe(true);
  expect(await alma.told()).toEqual(['quiet demo-task-1', 'quiet demo-task-1 over']);
  expect(await alma.task('demo-task-1')).toMatchObject({
    state: 'in progress',
    asked: '2093-12-09T10:00:00.000Z',
    snoozedUntil: '2093-12-09T10:00:00.000Z',
  });
  // Still once: the second question can be answered, not snoozed.
  const once = await alma.snooze('demo-task-1');
  expect([once.status, await once.json()]).toEqual([409, { refused: 'snoozed' }]);
  expect((await alma.stillOnIt('demo-task-1')).status).toBe(200);
  // A snooze is kept in the activity nowhere: the answer is.
  expect(await eventsOf('demo-task-1')).toEqual([
    `claimed ${alpha.member1}`,
    `still-on-it ${alpha.member1}`,
  ]);
  // Given back and held anew, the new hold has a snooze of its own.
  expect((await alma.giveBack('demo-task-1')).status).toBe(200);
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  expect(await alma.task('demo-task-1')).toMatchObject({ snoozedUntil: null });
  expect(await wakeAt('2093-12-16T10:00:00Z')).toBe(true);
  expect((await alma.snooze('demo-task-1')).status).toBe(200);
});

it('puts the question alone off with a snooze: a due date’s nudge inside the snoozed day still goes out', async () => {
  const [asta, alma] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-01T09:00:00Z'));
  const id = await asta.write({ due: '2093-12-09' });
  expect((await alma.claim(id)).status).toBe(200);
  expect(await wakeAt('2093-12-07T09:00:00Z')).toBe(true);
  expect(await alma.told()).toEqual([`due-soon ${id}`]);
  expect(await wakeAt('2093-12-08T09:00:00Z')).toBe(true);
  expect(await alma.told()).toEqual([`quiet ${id}`, `due-soon ${id}`]);
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-08T10:00:00Z'));
  expect((await alma.snooze(id)).status).toBe(200);
  // The due day's morning comes inside the snooze: the store wakes for it, and writes it.
  expect(await alarmAt()).toBe('2093-12-09T09:00:00.000Z');
  expect(await wakeAt('2093-12-09T09:00:00Z')).toBe(true);
  expect(await alma.told()).toEqual([`due-today ${id}`, `quiet ${id} over`, `due-soon ${id}`]);
  expect(await alarmAt()).toBe('2093-12-09T10:00:00.000Z');
});

it('shows no "given back by" on a task returned to Open after somebody else gave it back with a reason', async () => {
  const [alma, anton] = [await signedIn('alpha.member1'), await signedIn('alpha.member2')];
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-01T09:00:00Z'));
  expect((await alma.claim('demo-task-1')).status).toBe(200);
  expect((await alma.giveBack('demo-task-1')).status).toBe(200);
  expect(await anton.task('demo-task-1')).toMatchObject({
    givenBack: { by: 'Alma Example', reason: 'No time.' },
  });
  expect((await anton.claim('demo-task-1')).status).toBe(200);
  expect(await wakeAt('2093-12-08T09:00:00Z')).toBe(true);
  expect(await wakeAt('2093-12-11T09:00:00Z')).toBe(true);
  // Open again by the store's return, not by Alma's give-back of a week before.
  expect(await alma.task('demo-task-1')).toMatchObject({ state: 'open', givenBack: null });
});

it('a membership change that writes a due nudge refreshes the holder’s connected bell', async () => {
  vi.mocked(clock.now).mockReturnValue(new Date('2099-03-21T12:00:00Z'));
  const [asta, alma] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  const task = await asta.write({ due: '2099-03-24' });
  expect((await alma.claim(task)).status).toBe(200);
  const tab = await ask('/api/c/alpha/live?notifications=1', {
    headers: { ...alma.headers, Upgrade: 'websocket' },
  });
  const socket = tab.webSocket;
  if (!socket) throw new Error('The bell did not connect.');
  socket.accept();
  const events: string[] = [];
  socket.addEventListener('message', (event) => {
    events.push(String(event.data));
  });
  try {
    const now = new Date('2099-03-22T09:00:00Z');
    vi.mocked(clock.now).mockReturnValue(now);
    await store().changeMember(
      'demo-alpha.lead',
      'member-demo-alpha.coordinator',
      { status: 'paused' },
      now,
    );
    expect(await alma.told()).toEqual([`due-soon ${task}`]);
    await expect.poll(() => events).toContain('notifications.changed');
  } finally {
    socket.close();
  }
});

it('wakes a store that holds tasks and has no alarm with one pass, and moves the alarm when the chapter’s zone changes', async () => {
  const [asta, alma] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-01T06:00:00Z'));
  const id = await asta.write({ due: '2093-12-03' });
  expect((await alma.claim(id)).status).toBe(200);
  expect(await alarmAt()).toBe('2093-12-01T09:00:00.000Z');
  // A store from before the nudges, or one whose alarm the runtime gave up on: no alarm set.
  await runInDurableObject(store(), (_: ChapterStore, { storage }) => storage.deleteAlarm());
  expect(await alarmAt()).toBeNull();
  await evictDurableObject(store());
  // Woken by any request, it sets its alarm again, and writes what is due by now.
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-01T09:30:00Z'));
  expect(await alma.told()).toEqual([`due-soon ${id}`]);
  expect(await alarmAt()).toBe('2093-12-03T09:00:00.000Z');
  // The chapter moves to Tokyo: its morning is midnight UTC, and the alarm follows.
  expect((await asta.settings({ timeZone: 'Asia/Tokyo' })).status).toBe(200);
  expect(await alarmAt()).toBe('2093-12-03T00:00:00.000Z');
});

it('lets days pass in a chapter for the local app’s tests, as one of its members with the seed token and for nobody else: everything grows older, and the nudges due are written', async () => {
  const [alma, birk] = [await signedIn('alpha.member1'), await signedIn('beta.member1')];
  vi.spyOn(clock, 'now').mockReturnValue(new Date('2093-12-01T09:00:00Z'));
  expect((await alma.claim('demo-alpha-task-1')).status).toBe(200);
  const before = await alma.task('demo-alpha-task-1');
  const publicationTime = async () =>
    publicationSchema.parse(
      await (
        await ask('/api/c/alpha/feed/publications/alpha-welcome', { headers: alma.headers })
      ).json(),
    ).at;
  const published = Date.parse(await publicationTime());
  // Not without the token, not for a chapter one is not in, and not with words that are no days.
  expect((await alma.daysPass(7, {})).status).toBe(401);
  expect((await birk.daysPass(7, seed, 'alpha')).status).toBe(404);
  expect((await alma.daysPass(-1)).status).toBe(400);
  expect((await alma.daysPass('seven')).status).toBe(400);
  expect(await alma.told()).toEqual([]);

  expect((await alma.daysPass(7)).status).toBe(204);
  expect(Date.parse(await publicationTime())).toBe(published - 7 * 86_400_000);
  expect(await alma.told()).toEqual(['quiet demo-alpha-task-1']);
  // The due date moved with the rest: three weeks from the reset, less seven days.
  expect((await alma.task('demo-alpha-task-1'))?.due).toBe('2093-12-15');
  expect(before?.due).toBe('2093-12-22');
  // Nought days: woken once more, nothing twice.
  expect((await alma.daysPass(0)).status).toBe(204);
  expect(await alma.told()).toEqual(['quiet demo-alpha-task-1']);
  // Three more: returned, and the day a nudge was for moved with it.
  expect((await alma.daysPass(3)).status).toBe(204);
  expect(await alma.task('demo-alpha-task-1')).toMatchObject({ state: 'open' });
  expect(await nudgesKept()).toEqual([
    { kind: 'quiet', day: '2093-11-28' },
    { kind: 'returned', day: null },
  ]);
});
