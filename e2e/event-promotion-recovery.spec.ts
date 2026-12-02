import { expect } from '@playwright/test';
import { liveEvents } from '@nucleate/shared';
import { test } from './support/evidence';
import { workshop } from './support/workshop';

test('A promotion arriving during a lost response reaches the open waiting member @phone', async ({
  page,
  browser,
}) => {
  const { visit, path, at, slug } = await workshop(page);
  await visit('greta');
  await page.getByRole('button', { name: 'Sign up', exact: true }).press('Enter');
  await expect(page.getByText('You’re going.')).toBeVisible();
  const first = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    storageState: await page.context().storageState(),
  });
  try {
    const confirmed = await first.newPage();
    await confirmed.goto(path);
    await expect(confirmed.getByRole('button', { name: 'Cancel signup' })).toBeVisible();
    const connected = page.waitForEvent('websocket', (socket) =>
      socket.url().endsWith('/' + slug + '/live'),
    );
    await visit('nora');
    const socket = await connected;
    const endpoint = at + '/events/sample-workshop';
    let arrived!: () => void, release!: () => void;
    const held = new Promise<void>((resolve) => {
      arrived = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(endpoint + '/signup', async (write) => {
      const committed = await write.fetch();
      expect(committed.status()).toBe(200);
      await page.route(
        endpoint,
        async (read) => {
          const reply = await read.fetch();
          expect(((await reply.json()) as { signup: string }).signup).toBe('waiting');
          arrived();
          await gate;
          await read.fulfill({ response: reply });
        },
        { times: 1 },
      );
      await write.abort();
    });
    const waiting = page.getByRole('button', { name: 'Join waiting list' });
    await waiting.press('Enter');
    await held;
    try {
      const changed = socket.waitForEvent('framereceived', {
        predicate: (frame) => frame.payload === liveEvents.events,
      });
      await confirmed.getByRole('button', { name: 'Cancel signup' }).press('Enter');
      await expect(confirmed.getByText('Your signup was cancelled.')).toBeVisible();
      await changed;
      const server = await page.request.get(endpoint);
      expect(((await server.json()) as { signup: string }).signup).toBe('confirmed');
    } finally {
      release();
    }
    await expect(page.getByText('You’re going.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Cancel signup' })).toBeFocused();
  } finally {
    await first.close();
  }
});
