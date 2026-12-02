import { expect, type WebSocket } from '@playwright/test';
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
    const sockets: WebSocket[] = [];
    page.on('websocket', (socket) => {
      if (socket.url().endsWith('/' + slug + '/live')) sockets.push(socket);
    });
    await visit('nora');
    const nextEvent = () =>
      Promise.any(
        sockets
          .filter((socket) => !socket.isClosed())
          .map((socket) =>
            socket.waitForEvent('framereceived', {
              predicate: (frame) => frame.payload === liveEvents.events,
            }),
          ),
      );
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
    const joined = nextEvent();
    await waiting.press('Enter');
    await Promise.all([held, joined]);
    try {
      const changed = nextEvent();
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
