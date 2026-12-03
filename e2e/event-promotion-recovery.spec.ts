import { expect, type WebSocket } from '@playwright/test';
import { liveEvents } from '@nucleate/shared';
import { test as base } from './support/evidence';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { workshop } from './support/workshop';

const test = base.extend<{
  fullWorkshop: {
    endpoint: string;
    nextEvent: () => Promise<unknown>;
    cancelPlace: () => Promise<void>;
  };
}>({
  fullWorkshop: async ({ page, browser }, use) => {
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
      await use({
        endpoint,
        nextEvent,
        cancelPlace: async () => {
          const changed = nextEvent();
          await confirmed.getByRole('button', { name: 'Cancel signup' }).press('Enter');
          await expect(confirmed.getByText('Your signup was cancelled.')).toBeVisible();
          await changed;
          const server = await page.request.get(endpoint);
          expect(((await server.json()) as { signup: string }).signup).toBe('confirmed');
        },
      });
    } finally {
      await first.close();
    }
  },
});

test('A promotion arriving during a lost response reaches the open waiting member @phone', async ({
  page,
  fullWorkshop: { endpoint, nextEvent, cancelPlace },
}) => {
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
    await cancelPlace();
  } finally {
    release();
  }
  await expect(page.getByText('You’re going.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel signup' })).toBeFocused();
});

test('A promotion arriving during foreground verification reaches the returning member @phone', async ({
  page,
  fullWorkshop: { endpoint, nextEvent, cancelPlace },
}) => {
  const joined = nextEvent();
  await page.getByRole('button', { name: 'Join waiting list' }).press('Enter');
  await joined;
  const waiting = page.getByText('You’re on the waiting list.', { exact: true });
  await expect(waiting).toBeVisible();
  const calendar = page.getByRole('button', { name: 'Add to calendar' });
  await calendar.focus();

  await returnToMemberTab(page, {
    url: endpoint,
    covered: async () => {
      await expect(waiting).toHaveCount(0);
    },
    whileHeld: async () => {
      // The authenticated foreground response already contains the waiting signup.
      const server = await page.request.get(endpoint);
      expect(((await server.json()) as { signup: string }).signup).toBe('waiting');
      await cancelPlace();
    },
  });
  await expect(page.getByText('You’re going.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel signup' })).toBeVisible();
  await expect(calendar).toBeFocused();
});

test('The first event subscription recovers a promotion missed by the pending initial read @phone', async ({
  page,
  browser,
  fullWorkshop: { endpoint, nextEvent, cancelPlace },
}) => {
  const joined = nextEvent();
  await page.getByRole('button', { name: 'Join waiting list' }).press('Enter');
  await joined;
  await expect(page.getByText('You’re on the waiting list.', { exact: true })).toBeVisible();

  const returning = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    storageState: await page.context().storageState(),
    viewport: page.viewportSize(),
  });
  const tab = await returning.newPage();
  let attempted!: () => void;
  const connecting = new Promise<void>((resolve) => {
    attempted = resolve;
  });
  let subscribe!: () => void;
  const handshake = new Promise<void>((resolve) => {
    subscribe = resolve;
  });
  const initial = await holdMemberResponse(tab, endpoint, 'GET');
  try {
    await tab.routeWebSocket('**/live', async (route) => {
      attempted();
      await handshake;
      route.connectToServer();
    });
    await tab.goto(new URL(page.url()).pathname);
    await Promise.all([initial.held, connecting]);
    initial.letNewThrough();
    // The true waiting snapshot is already captured. This tab has no subscription for the promotion.
    await cancelPlace();
    subscribe();
    const confirmed = tab.getByText('You’re going.', { exact: true });
    await expect(confirmed).toBeVisible();
    const arriving = tab.waitForResponse(
      (response) => new URL(response.url()).pathname === endpoint,
    );
    initial.release();
    expect(await (await arriving).json()).toMatchObject({ signup: 'waiting' });
    // Let the browser render the older response. The verified promotion must still be on screen.
    await tab.evaluate(
      () =>
        new Promise<void>((done) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              done();
            });
          });
        }),
    );
    await expect(confirmed).toBeVisible();
    await expect(tab.getByRole('button', { name: 'Cancel signup' })).toBeVisible();
  } finally {
    subscribe();
    await initial.remove();
    await returning.close();
  }
});
