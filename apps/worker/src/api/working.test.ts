import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeEach, expect, it, vi } from 'vitest';
import { liveEvents, meSchema } from '@nucleate/shared';
import { focusSchema, workingSchema, type StartFocus } from '@nucleate/shared/focus';
import type { ChapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import worker from '../index';

// Who is working now (story 7.3): what a member is told of the others' sessions in their own
// chapter. Who, and on what; never a time, never a hidden member, never another chapter. The
// clock is the server's one clock, which these tests set. Nothing here waits for a session.

const origin = 'https://nucleate.test';
const minute = 60_000;
const morning = Date.parse('2037-03-26T09:00:00Z');
const seed = { Authorization: `Bearer ${env.SEED_TOKEN ?? ''}` };
const ask = (path: string, init?: RequestInit) =>
  worker.fetch(new Request(origin + path, init), env);
const idOf = (person: string) => `member-demo-alpha.${person}`;
const [aksel, alma, anton] = [idOf('coordinator'), idOf('member1'), idOf('member2')];
const noProfile = { line: '', work: '', skills: [], wants: [], timeZone: null, showEmail: false };

/** Sets the server's clock to so many minutes after the morning these tests start in. */
const after = (minutes: number) =>
  vi.spyOn(clock, 'now').mockReturnValue(new Date(morning + minutes * minute));

/** A browser signed in as a demo person, and what it asks of the sessions of its chapter. */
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
  const at = `/api/c/${chapter}`;
  const send = (path: string, body: unknown, method = 'POST') =>
    ask(at + path, { method, headers, body: JSON.stringify(body) });
  const moved = async (answer: Response, status = 200) => {
    expect(answer.status).toBe(status);
    return focusSchema.parse(await answer.json()).session?.id ?? '';
  };
  const me = async () => meSchema.parse(await (await ask(`${at}/me`, { headers })).json()).member;
  return {
    headers,
    me,
    /** Who else is working, as the server answers: the answer itself, for its status and its words. */
    asks: (more: Record<string, string> = {}) =>
      ask(`${at}/sessions/working`, { headers: { ...headers, ...more } }),
    /** Who else is working, as name and what on. */
    working: async () =>
      workingSchema
        .parse(await (await ask(`${at}/sessions/working`, { headers })).json())
        .working.map(({ member, label }) => `${member.name}: ${label}`),
    start: async (label: string, minutes: StartFocus['minutes'] = 25) =>
      moved(
        await send('/sessions', { id: crypto.randomUUID(), label, taskId: null, minutes }),
        201,
      ),
    /** A start as the form sends it: with who the member was told sees what they work on. */
    startTold: (shown: boolean) =>
      send('/sessions', {
        ...{ id: crypto.randomUUID(), label: 'Draft the partner email', taskId: null },
        ...{ minutes: 25, shown },
      }),
    pause: async (id: string) => moved(await send(`/sessions/${id}/pause`, {})),
    resume: async (id: string) => moved(await send(`/sessions/${id}/resume`, {})),
    end: async (id: string, body: unknown = {}) => moved(await send(`/sessions/${id}/end`, body)),
    focus: async () => focusSchema.parse(await (await ask(`${at}/sessions`, { headers })).json()),
    /** Saves the member's profile as it is, with their choice of who sees that they are in a session. */
    show: async (showWorking: boolean | undefined) => {
      const saved = await send(
        '/me',
        { ...noProfile, name: (await me()).name, showWorking },
        'PUT',
      );
      expect(saved.status).toBe(200);
    },
    minutesPass: (minutes: number) =>
      ask(`/api/demo/c/${chapter}/session-minutes-pass`, {
        method: 'POST',
        headers: { ...headers, ...seed },
        body: JSON.stringify({ minutes }),
      }),
    change: (member: string, change: unknown) => send(`/people/${member}`, change, 'PATCH'),
    claim: (task: string) => send(`/tasks/${task}/claim`, {}),
    person: (member: string) => ask(`${at}/people/${member}`, { headers }),
    /** Opens a tab's socket into the chapter, as the app's page does, and keeps what it hears. */
    tab: async () => {
      const opened = await ask(`${at}/live`, { headers: { ...headers, Upgrade: 'websocket' } });
      const socket = opened.webSocket;
      if (!socket) throw new Error('The live route opened no websocket.');
      socket.accept();
      const heard: string[] = [];
      socket.addEventListener('message', (event) => {
        heard.push(String(event.data));
      });
      return heard;
    },
  };
}

const store = () => env.CHAPTER.getByName('demo-alpha');
/** When Alpha's store is set to wake next. */
const alarmAt = () =>
  runInDurableObject(store(), (_: ChapterStore, { storage }) => storage.getAlarm());
const word = liveEvents.working;
/** A socket's words arrive in their order, a moment after the answer to the change that said them. */
const hears = (heard: string[], words: string[]) =>
  vi.waitFor(() => {
    expect(heard).toEqual(words);
  });
/**
 * What a tab heard before a later word reached it. Words arrive in the order they were said, so
 * once the tab has the word of a change made afterwards, a task claimed, everything said before
 * it is there: that nothing was said is read from what did arrive, and not from a wait.
 */
async function heardBefore(tab: string[], claims: () => Response | Promise<Response>) {
  expect((await claims()).status).toBe(200);
  await vi.waitFor(() => {
    expect(tab).toContain(liveEvents.tasks);
  });
  return tab.splice(0).slice(0, -1);
}

// The demo chapters start anew in the morning these tests are set in, so that nothing of theirs
// is overdue and the store's next wake is the one a test is about.
beforeEach(async () => {
  vi.restoreAllMocks();
  after(0);
  const reset = await ask('/api/demo/reset', { method: 'POST', headers: seed });
  expect(reset.status).toBe(204);
});

it('tells a member who else in their chapter is in a session and on what, and nothing else of it', async () => {
  const [lead, one, two] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
  ];
  expect(await (await lead.asks()).json()).toEqual({ working: [] });

  await two.start('Write the newsletter', null);
  await one.start('  Call   the venue ', 50);
  after(10);
  // By name, each as the other members see a member, with what they work on: no start, no
  // length, no count, no state.
  const answer = await lead.asks();
  expect(answer.status).toBe(200);
  expect(await answer.json()).toEqual({
    working: [
      { member: { id: alma, name: 'Alma Example', photo: null }, label: 'Call the venue' },
      { member: { id: anton, name: 'Anton Example', photo: null }, label: 'Write the newsletter' },
    ],
  });
  // Who else: a member in a session is not told of themselves.
  expect(await one.working()).toEqual(['Anton Example: Write the newsletter']);
  expect(await two.working()).toEqual(['Alma Example: Call the venue']);
});

it('lists who is working now: not a paused session, one whose time is up, one stopped after four hours or one that ended', async () => {
  const [lead, one, two, three] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
    await signedIn('alpha.coordinator'),
  ];
  const [paused, ended] = [await one.start('Paused'), await three.start('Ended')];
  await two.start('No limit', null);
  await lead.start('Fifty minutes', 50);
  expect(await three.working()).toHaveLength(3);

  await one.pause(paused);
  await three.end(ended);
  expect(await three.working()).toEqual(['Anton Example: No limit', 'Asta Example: Fifty minutes']);
  await one.resume(paused);
  expect(await three.working()).toHaveLength(3);

  // Alma's time is up the moment her 25 minutes are counted, and not a minute before.
  after(24);
  expect(await three.working()).toHaveLength(3);
  after(25);
  expect(await three.working()).toEqual(['Anton Example: No limit', 'Asta Example: Fifty minutes']);
  after(50);
  expect(await three.working()).toEqual(['Anton Example: No limit']);
  after(239);
  expect(await three.working()).toEqual(['Anton Example: No limit']);
  after(240);
  expect(await three.working()).toEqual([]);
});

it('shows a hidden member to nobody else, in what is sent and in what is said to the tabs, and their sessions still count for them', async () => {
  const [lead, one, two] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
  ];
  expect((await one.me()).showWorking).toBe(true);
  await one.show(false);
  expect((await one.me()).showWorking).toBe(false);
  await two.start('Write the newsletter', null);
  const heard = await lead.tab();
  const wake = await alarmAt();

  // Her session starts, pauses, resumes and runs on, and nothing reaches anybody else: no row,
  // no word in the answer, no word to a tab, and no wake of the store for it.
  const id = await one.start('Draft the partner email', 50);
  await one.pause(id);
  await one.resume(id);
  for (const other of [lead, two]) {
    const sent = await (await other.asks()).text();
    expect(sent).not.toContain('Alma');
    expect(sent).not.toContain(alma);
    expect(sent).not.toContain('Draft the partner email');
  }
  expect(await lead.working()).toEqual(['Anton Example: Write the newsletter']);
  expect(await alarmAt()).toBe(wake);
  // That she chose to be hidden is hers to know too: her page, as a lead reads it, does not say.
  const page = await lead.person(alma);
  expect(page.status).toBe(200);
  expect(await page.json()).not.toHaveProperty('showWorking');

  // It counts for her as any session does: its time, its end, its record.
  after(30);
  expect((await one.focus()).session).toMatchObject({ id, state: 'running', ms: 30 * minute });
  await one.end(id, { record: { done: 'Sent the email', share: false } });
  expect(await heardBefore(heard, () => lead.claim('demo-task-1'))).toEqual([]);
  const kept = await runInDurableObject(store(), (_: ChapterStore, { storage }) =>
    storage.sql
      .exec('SELECT member_id, worked_seconds, done FROM focus_sessions WHERE id = ?', id)
      .toArray(),
  );
  expect(kept).toEqual([{ member_id: alma, worked_seconds: 30 * 60, done: 'Sent the email' }]);
});

it('says nothing to the tabs for a hidden member’s session after the store has slept, though a listed session stands at time up', async () => {
  const [lead, one, two] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
  ];
  await one.show(false);
  // Anton's 25 minutes run out, the store wakes and tells its tabs, and he leaves his session
  // standing at "Time is up" for the rest of the day.
  await two.start('Write the newsletter', 25);
  const awake = await lead.tab();
  after(25);
  expect(await runDurableObjectAlarm(store())).toBe(true);
  await hears(awake, [word]);

  // The store sleeps. What wakes it is the hidden member, whose session says nothing to anybody.
  await evictDurableObject(store());
  const heard = await lead.tab();
  after(40);
  const id = await one.start('Draft the partner email', 50);
  await one.pause(id);
  await one.resume(id);
  await one.end(id);
  expect(await heardBefore(heard, () => lead.claim('demo-task-1'))).toEqual([]);
});

it('takes a member out of the list the moment they hide, puts them back when they show themselves, and keeps the choice through a save that does not say it', async () => {
  const [lead, one] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  await one.start('Call the venue', null);
  const heard = await lead.tab();
  expect(await lead.working()).toEqual(['Alma Example: Call the venue']);

  await one.show(false);
  expect(await lead.working()).toEqual([]);
  // A page that was loaded before the choice existed saves a profile without it: still hidden.
  await one.show(undefined);
  expect((await one.me()).showWorking).toBe(false);
  expect(await lead.working()).toEqual([]);
  await one.show(true);
  expect(await lead.working()).toEqual(['Alma Example: Call the venue']);
  // The list changed twice, and the tabs were told twice: a save that changed nothing said nothing.
  expect(await heardBefore(heard, () => lead.claim('demo-task-1'))).toEqual([word, word]);

  // A choice made outside a session changes no list, and no tab hears of it.
  const [two, quiet] = [await signedIn('alpha.member2'), await one.tab()];
  await two.show(false);
  await two.show(true);
  expect(await heardBefore(quiet, () => lead.claim('demo-task-2'))).toEqual([]);
});

it('starts no session under a sentence that is no longer true: the form is told who sees the words, and says so with its start', async () => {
  const [lead, one] = [await signedIn('alpha.lead'), await signedIn('alpha.member1')];
  expect((await one.focus()).shown).toBe(true);
  await one.show(false);
  expect((await one.focus()).shown).toBe(false);

  // Her form said "Only you see this", and meanwhile she chose to be seen, on another device.
  await one.show(true);
  const refused = await one.startTold(false);
  expect(refused.status).toBe(409);
  // Nothing started, and the answer is her focus as it stands, with who sees it now.
  expect(focusSchema.parse(await refused.json())).toMatchObject({ session: null, shown: true });
  expect((await one.focus()).session).toBeNull();
  expect(await lead.working()).toEqual([]);

  // Told what is true, either way, the session starts; so does one from a page that says nothing.
  expect((await one.startTold(true)).status).toBe(201);
  expect(await lead.working()).toEqual(['Alma Example: Draft the partner email']);
  const two = await signedIn('alpha.member2');
  await two.show(false);
  expect((await two.startTold(true)).status).toBe(409);
  expect((await two.startTold(false)).status).toBe(201);
  expect(await lead.working()).toEqual(['Alma Example: Draft the partner email']);
  const three = await signedIn('alpha.coordinator');
  await three.start('Call the venue');
});

it('tells the chapter’s open tabs when the list changes, and no tab of another chapter', async () => {
  const [lead, one, birk] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member1'),
    await signedIn('beta.member1'),
  ];
  const [heard, inBeta] = [await lead.tab(), await birk.tab()];

  const id = await one.start('Call the venue');
  await one.pause(id);
  await one.resume(id);
  await one.end(id);
  await hears(heard, [word, word, word, word]);
  expect(await heardBefore(inBeta, () => birk.claim('demo-task-1'))).toEqual([]);
});

it('wakes the store when a listed session’s time runs out, and tells the tabs then', async () => {
  const [lead, one, two] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member1'),
    await signedIn('alpha.member2'),
  ];
  const before = await alarmAt();
  const id = await one.start('Call the venue', 25);
  expect(await alarmAt()).toBe(morning + 25 * minute);
  // A pause puts the end off for as long as it lasts, and nothing waits for a paused session.
  after(5);
  await one.pause(id);
  expect(await alarmAt()).toBe(before);
  after(15);
  await one.resume(id);
  expect(await alarmAt()).toBe(morning + 35 * minute);
  // A session with no limit is stopped after four hours, which ends its place in the list too.
  await two.start('Write the newsletter', null);
  expect(await alarmAt()).toBe(morning + 35 * minute);

  const heard = await lead.tab();
  after(35);
  expect(await runDurableObjectAlarm(store())).toBe(true);
  await hears(heard, [word]);
  expect(await lead.working()).toEqual(['Anton Example: Write the newsletter']);
  expect(await alarmAt()).toBe(morning + (15 + 240) * minute);

  // A store that slept meanwhile still has the moment it was waiting for, which it keeps in its
  // storage. When a member's write comes first at that moment, here a hidden member's start, the
  // write says nothing of it and leaves the alarm where it was: the wake tells the tabs, once.
  await evictDurableObject(store());
  const later = await lead.tab();
  after(15 + 240);
  const hidden = await signedIn('alpha.coordinator');
  await hidden.show(false);
  await hidden.start('Draft the partner email', 50);
  expect(await lead.working()).toEqual([]);
  expect(await heardBefore(later, () => lead.claim('demo-task-1'))).toEqual([]);
  expect(await alarmAt()).toBe(morning + (15 + 240) * minute);
  expect(await runDurableObjectAlarm(store())).toBe(true);
  expect(await heardBefore(later, () => lead.claim('demo-task-2'))).toEqual([word]);
  // Nothing is left to wait for among the listed, and a second wake says nothing more.
  expect(await alarmAt()).not.toBe(morning + (15 + 240) * minute);
  await runDurableObjectAlarm(store());
  expect(await heardBefore(later, () => lead.claim('demo-task-3'))).toEqual([]);
});

it('drops a member from the list when a lead pauses their membership, and tells the tabs', async () => {
  const [lead, one, three] = [
    await signedIn('alpha.lead'),
    await signedIn('alpha.member1'),
    await signedIn('alpha.coordinator'),
  ];
  await one.start('Call the venue', null);
  const heard = await three.tab();
  expect(await three.working()).toEqual(['Alma Example: Call the venue']);

  expect((await lead.change(alma, { status: 'paused' })).status).toBe(200);
  expect(await three.working()).toEqual([]);
  expect((await lead.change(alma, { status: 'active' })).status).toBe(200);
  expect(await three.working()).toEqual(['Alma Example: Call the venue']);
  await vi.waitFor(() => {
    expect(heard.filter((said) => said === word)).toEqual([word, word]);
  });
});

it('keeps each chapter on its own: a member of another chapter gets nothing, and is shown nobody of this one', async () => {
  const [one, birk] = [await signedIn('alpha.member1'), await signedIn('beta.member1')];
  await one.start('Call the venue', null);
  const betas = await signedIn('beta.lead');
  expect(await betas.working()).toEqual([]);

  // Asked at Alpha's address, Beta's member is answered as at an address of no chapter.
  const asAt = (chapter: string) =>
    ask(`/api/c/${chapter}/sessions/working`, { headers: birk.headers });
  const [refused, nowhere] = [await asAt('alpha'), await asAt('nowhere')];
  expect([refused.status, nowhere.status]).toEqual([404, 404]);
  expect(await refused.text()).toBe(await nowhere.text());

  // Nobody who is not signed in is answered, and a tab opened as another member is told so.
  expect((await ask('/api/c/alpha/sessions/working', { headers: { Origin: origin } })).status).toBe(
    401,
  );
  expect((await one.asks({ 'X-Expected-Member': aksel })).status).toBe(412);
  expect((await one.asks({ 'X-Expected-Member': alma })).status).toBe(200);
});
