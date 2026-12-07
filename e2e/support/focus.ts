import { randomUUID } from 'node:crypto';
import type { StartFocus } from '@nucleate/shared/focus';
import { expect, type Page } from '@playwright/test';
import { readSettings } from '../../scripts/lib/local-settings.mjs';
import type { gammaWith } from './gamma';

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
