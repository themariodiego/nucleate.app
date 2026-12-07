import { randomUUID } from 'node:crypto';
import { dateIn } from '@nucleate/shared';
import {
  focusSchema,
  workingSchema,
  type FocusLength,
  type StartFocus,
} from '@nucleate/shared/focus';
import { expect, type APIRequest, type Page } from '@playwright/test';
import { readSettings } from '../../scripts/lib/local-settings.mjs';
import { copenhagen, names, ownPage, type gammaWith, type Who } from './gamma';

// What the specs of the focus stories share (Epic 7): a session started and aged without the
// page, and the names a person finds the session screen's parts by.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const seedToken = { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` };

export const title = (page: Page, words: string) =>
  page.getByRole('heading', { level: 1, name: words });
/** The time of the session: what is left of a length, or what has been worked with no limit. */
export const time = (page: Page) => page.getByRole('timer');
export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Where a session starts: the Focus place's button. */
export const start = (page: Page) => button(page, 'Start session');
/** The one line a session ends with (story 7.2). */
export const done = (page: Page) => page.getByLabel('What did you get done?', { exact: true });

/** Starts a session as whoever is signed in, as their page would. */
export const started = (gamma: Gamma, session: Omit<StartFocus, 'id' | 'taskId'>) =>
  gamma.send('POST', `${gamma.at}/sessions`, { id: randomUUID(), taskId: null, ...session }, 201);

/**
 * Lets minutes pass for the session of whoever is signed in, and for nothing else: the local
 * app's one way to see an hour of a session without waiting for it
 * (`POST /api/demo/c/:chapter/session-minutes-pass`).
 */
export async function minutesPass(page: Page, gamma: Gamma, minutes: number) {
  const sent = await page.request.post(`/api/demo/c/${gamma.slug}/session-minutes-pass`, {
    headers: seedToken,
    data: { minutes },
  });
  expect(sent.status(), `${minutes} minutes pass`).toBe(204);
}

/**
 * A session of so many minutes, recorded without the page as whoever is signed in (story 7.4): it
 * starts now, the minutes pass for it, which moves its start back by as much, and it ends with
 * its line, shared to the feed or not. Answers a moment of the day the session started on by
 * Gamma's calendar, which is the day it counts on: half an hour after midnight, a session of an
 * hour started yesterday. The server stamps the start between two readings of this machine's
 * clock. A start that the two put on different days, on the stroke of Gamma's midnight, is ended
 * unrecorded, as a session under five minutes is, and begun again: the day is known, not guessed.
 */
export async function recorded(
  page: Page,
  gamma: Gamma,
  session: { on: string; minutes: number; done: string; share?: boolean },
): Promise<number> {
  const back = session.minutes * 60_000;
  const dayOf = (read: number) => dateIn(new Date(read - back), copenhagen);
  const before = Date.now();
  const began = await started(gamma, { label: session.on, minutes: null });
  const after = Date.now();
  const end = `${gamma.at}/sessions/${focusSchema.parse(await began.json()).session?.id ?? ''}/end`;
  if (dayOf(before) !== dayOf(after)) {
    await gamma.send('POST', end, {});
    return recorded(page, gamma, session);
  }
  await minutesPass(page, gamma, session.minutes);
  await gamma.send('POST', end, { record: { done: session.done, share: session.share ?? false } });
  return after - back;
}

/** Opens the session screen and waits until it has the session. */
export async function openSession(page: Page, gamma: Gamma, on: string) {
  await page.goto(`/${gamma.slug}/session`);
  await expect(title(page, on)).toBeVisible();
}

/**
 * Ends the session on screen: End, and End session at the step that asks first (story 7.2), with
 * the one line where the session is long enough to be recorded.
 */
export async function end(page: Page, line?: string) {
  await button(page, 'End').click();
  if (line !== undefined) await done(page).fill(line);
  await button(page, 'End session').click();
  await expect(start(page)).toBeVisible();
}

const clocks = new WeakSet<Page>();
/**
 * Stops the page's clock for a step that names a toast, which would otherwise leave after four
 * seconds. The clock is installed once for a page, and resumed after the step.
 */
export async function stopClock(page: Page) {
  if (!clocks.has(page)) await page.clock.install();
  clocks.add(page);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
}

/**
 * One of Gamma's people in a browser of their own (story 7.3), while the page is somebody else's:
 * their session started, moved and made older as their own page would. It leaves the page signed
 * in as them, so the test says who the page is next.
 */
export async function browserOf(request: APIRequest, page: Page, gamma: Gamma, who: Who) {
  await gamma.signInAs(who);
  const own = await request.newContext({
    baseURL: ownPage().Origin,
    storageState: { cookies: await page.context().cookies(), origins: [] },
    extraHTTPHeaders: ownPage(),
  });
  const sessions = `${gamma.at}/sessions`;
  let id = '';
  const send = async (path: string, data: unknown, status = 200, headers = {}) => {
    const sent = await own.post(path, { data, headers });
    expect(sent.status(), `${who}: POST ${path}`).toBe(status);
  };
  return {
    start: async (label: string, minutes: FocusLength | null) => {
      id = randomUUID();
      await send(sessions, { id, label, taskId: null, minutes }, 201);
    },
    pause: () => send(`${sessions}/${id}/pause`, {}),
    resume: () => send(`${sessions}/${id}/resume`, {}),
    /** Ends a session of under five minutes, which ends with nothing said. */
    end: () => send(`${sessions}/${id}/end`, {}),
    minutesPass: (minutes: number) =>
      send(`/api/demo/c/${gamma.slug}/session-minutes-pass`, { minutes }, 204, seedToken),
    /** Who else is working now, as they are told: each by name and what on. */
    working: async () => {
      const told = await own.get(`${sessions}/working`);
      expect(told.status(), `${who}: GET ${sessions}/working`).toBe(200);
      return workingSchema
        .parse(await told.json())
        .working.map(({ member, label }) => `${member.name}: ${label}`);
    },
    /** Saves their profile with the choice of who sees that they are in a session, as its page would. */
    show: async (showWorking: boolean) => {
      const said = { line: '', work: '', skills: [], wants: [], timeZone: null, showEmail: false };
      const saved = await own.put(`${gamma.at}/me`, {
        data: { ...said, name: names[who], showWorking },
      });
      expect(saved.status(), `${who}: PUT ${gamma.at}/me`).toBe(200);
    },
    close: () => own.dispose(),
  };
}
