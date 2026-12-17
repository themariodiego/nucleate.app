import { outboxSchema } from '@nucleate/shared';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith, ownPage } from './support/gamma';
import { expectFocusThenTab, holdAnswers } from './support/keyboard';

test('Email preferences keep the keyboard through a save, rollback and retry @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await page.goto('/' + gamma.slug + '/notifications');
  const group = page.getByRole('group', { name: 'Email preferences' });
  const mention = group.getByRole('checkbox', { name: 'Mentions' });
  const review = group.getByRole('checkbox', { name: 'Review results' });
  const digest = group.getByRole('checkbox', { name: 'Weekly digest' });
  await expect(mention).toBeChecked();
  await mention.focus();
  // Space is a native checkbox activation. The next Tab must work both while the answer
  // is held and after it arrives, even when the member has deliberately moved on.
  for (const move of [false, true]) {
    for (const success of [true, false, true]) {
      const gate = await holdAnswers(page, '**/notifications/preferences');
      const before = await mention.isChecked();
      await page.keyboard.press('Space');
      await gate.requested;
      await expect(group).toHaveAttribute('aria-busy', 'true');
      await expect(mention).toBeChecked({ checked: !before });
      await expectFocusThenTab(mention, review);
      await page.keyboard.press('Space');
      await expect(review).toBeChecked();
      if (!move) await page.keyboard.press('Shift+Tab');
      gate.answer(success);
      await expect(group).not.toHaveAttribute('aria-busy', 'true');
      await expect(mention).toBeChecked({ checked: success ? !before : before });
      if (!success) await expect(group.getByRole('alert')).toBeVisible();
      if (move) {
        await expectFocusThenTab(review, digest);
        await page.keyboard.press('Shift+Tab');
      } else {
        await expectFocusThenTab(mention, review);
      }
      await page.keyboard.press('Shift+Tab');
      await expect(mention).toBeFocused();
    }
  }
  await expect(group.getByRole('alert')).toHaveCount(0);
  await page.reload();
  await expect(mention).toBeChecked();
});

test('A lost preference acknowledgement shows the setting the chapter actually saved', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await page.goto('/' + gamma.slug + '/notifications');
  const setting = page.getByRole('checkbox', { name: 'Mentions' });
  await expect(setting).toBeChecked();
  await page.route('**/notifications/preferences', async (route) => {
    if (route.request().method() === 'PUT') {
      const committed = await route.fetch();
      expect(committed.ok()).toBe(true);
      await route.abort();
    } else await route.continue();
  });
  await setting.press('Space');
  await expect(setting).toBeEnabled();
  await expect(setting).not.toBeChecked();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expectFocusThenTab(setting, page.getByRole('checkbox', { name: 'Review results' }));
  await page.reload();
  await expect(setting).not.toBeChecked();
});

async function notificationActors(page: Page) {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const { member } = (await (await gamma.send('GET', gamma.at + '/me')).json()) as {
    member: { id: string };
  };
  await gamma.signInAs('greta');
  const task = await gamma.task({
    title: 'Prepare the demo welcome',
    state: 'open',
    why: 'Welcome everyone.',
    done: 'A welcome is ready.',
  });
  const mention = () =>
    gamma.send(
      'POST',
      gamma.at + '/tasks/' + task.id + '/comments',
      { body: 'Thanks @[' + member.id + ']' },
      201,
    );
  return { gamma, task, mention };
}

test('Phone wordmark keeps its clear space beside the bell and the unread link fills its row', async ({
  page,
}) => {
  const { gamma, task, mention } = await notificationActors(page);
  await mention();
  await gamma.signInAs('nora');
  await page.goto('/' + gamma.slug + '/notifications');
  const bell = page.getByRole('banner').getByRole('link', { name: 'Notifications, 1 unread' });
  const row = page.getByRole('list', { name: 'Unread' }).getByRole('listitem');
  const link = row.getByRole('link', { name: new RegExp(task.title) });
  for (const width of [360, 390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(link).toBeVisible();
    const target = await link.boundingBox();
    const item = await row.boundingBox();
    if (!target || !item) throw new Error('The unread row did not render.');
    expect(target.height).toBeGreaterThanOrEqual(44);
    expect(target.width).toBeGreaterThanOrEqual(item.width - 1);
    expect(target.height).toBeGreaterThanOrEqual(item.height - 1);
    if (width < 480) {
      const logo = await page.getByRole('banner').getByRole('img').boundingBox();
      const control = await bell.boundingBox();
      if (!logo || !control) throw new Error('The phone header did not render.');
      expect(logo.height).toBe(32);
      expect(Math.abs(logo.x + logo.width / 2 - width / 2)).toBeLessThan(1);
      expect(
        Math.max(control.x - logo.x - logo.width, control.y - logo.y - logo.height),
      ).toBeGreaterThanOrEqual(32);
      expect(control.x + control.width).toBeLessThanOrEqual(width);
    }
  }
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: task.title })).toBeVisible();
});

test('An invalid stop link has its own explanation and a temporary failure can retry', async ({
  page,
}) => {
  const gate = await holdAnswers(page, '**/api/unsubscribe');
  await page.goto('/settings/unsubscribe#invalid');
  await page.getByRole('button', { name: 'Turn off emails', exact: true }).click();
  await gate.requested;
  gate.answer(false);
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await page.unroute('**/api/unsubscribe');
  await retry.click();
  await expect(page.getByRole('heading', { name: 'This email link is invalid' })).toBeVisible();
  await expect(retry).toHaveCount(0);
  await page.getByRole('link', { name: 'Go to your chapter' }).click();
  await expect(page.getByRole('button', { name: /sign-in link/i })).toBeVisible();
});

test('A chapter named unsubscribe still has its own home', async ({ page }) => {
  const { OPERATOR_TOKEN = '', SEED_TOKEN = '' } = readSettings();
  const lead = 'greta.unsubscribe@nucleate.test';
  const started = await page.request.post('/api/operator/chapters', {
    headers: { Authorization: 'Bearer ' + OPERATOR_TOKEN },
    data: { name: 'Example Chapter', slug: 'unsubscribe', country: 'DK', lead },
  });
  expect([201, 409]).toContain(started.status());
  const mailbox = async () =>
    outboxSchema
      .parse(
        await (
          await page.request.get('/api/demo/outbox?to=' + lead, {
            headers: { Authorization: 'Bearer ' + SEED_TOKEN },
          })
        ).json(),
      )
      .map(({ link }) => new URL(link, 'http://localhost'));
  const joining = started.status() === 201;
  const before = joining ? [] : (await mailbox()).map((u) => u.hash);
  if (!joining) {
    const asked = await page.request.post('/api/sign-in/links', {
      headers: ownPage(),
      data: { email: lead },
    });
    expect(asked.status()).toBe(204);
  }
  const wayIn = joining ? '/invitation' : '/sign-in';
  const freshLink = async () =>
    (await mailbox()).find((u) => u.pathname === wayIn && !before.includes(u.hash));
  await expect.poll(freshLink).toBeTruthy();
  const opened = await page.request.post('/api' + wayIn, {
    headers: ownPage(),
    data: { token: (await freshLink())?.hash.slice(1) },
  });
  expect(opened.ok()).toBe(true);
  const named = await page.request.put('/api/c/unsubscribe/me', {
    headers: ownPage(),
    data: {
      name: 'Greta Example',
      line: '',
      work: '',
      skills: [],
      wants: [],
      timeZone: null,
      showEmail: false,
    },
  });
  expect(named.ok()).toBe(true);
  await page.goto('/unsubscribe');
  await expect(page).toHaveURL('/unsubscribe/home');
  await expect(page.getByText(/Greta Example, .* of Example Chapter/)).toBeVisible();
});

test('An already issued stop link still updates only the intended member', async ({ page }) => {
  const { gamma, mention } = await notificationActors(page);
  await mention();
  await gamma.signInAs('nora');
  const { member } = (await (await gamma.send('GET', gamma.at + '/me')).json()) as {
    member: { email: string };
  };
  await page.goto('/demo/inbox');
  const email = page
    .getByRole('listitem')
    .filter({ has: page.getByText(member.email, { exact: true }) })
    .filter({ hasText: 'mentioned you' });
  const stop = email.getByRole('link', { name: /Stop mention emails/ });
  const href = await stop.getAttribute('href');
  expect(href).toMatch(/^\/settings\/unsubscribe#[0-9a-f]{64}$/);
  await page.context().clearCookies();
  const posts: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/unsubscribe') {
      posts.push(request.url());
    }
  });
  await page.goto('/unsubscribe' + new URL(href ?? '', page.url()).hash, {
    waitUntil: 'networkidle',
  });
  await expect(page.getByRole('heading', { name: 'Turn off these emails' })).toBeVisible();
  // Visiting an unsubscribe link without clicking never unsubscribes (email scanner safe).
  expect(posts).toEqual([]);
  await page.reload({ waitUntil: 'networkidle' });
  expect(posts).toEqual([]);
  await page.getByRole('button', { name: 'Turn off emails', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'These emails are turned off' })).toBeVisible();
  await expect(page).toHaveURL('/settings/unsubscribe');
  // Pasting the next link in the same tab only changes the fragment. It has its own answer.
  await page.goto('/settings/unsubscribe#invalid');
  await page.getByRole('button', { name: 'Turn off emails', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'This email link is invalid' })).toBeVisible();
  await gamma.signInAs('nora');
  await expect(
    (await gamma.send('GET', gamma.at + '/notifications/preferences')).json(),
  ).resolves.toEqual({ mention: false, review: true, digest: true });
  await gamma.signInAs('greta');
  await expect(
    (await gamma.send('GET', gamma.at + '/notifications/preferences')).json(),
  ).resolves.toEqual({ mention: true, review: true, digest: true });
});

// Each gate separates a real chapter write, the socket handshake and the HTTP snapshots.
function gate() {
  let open!: () => void;
  const waits = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open, waits };
}

test('The first subscription recovers a missed notification and ignores older overlapping reads', async ({
  page,
  browser,
}) => {
  const { gamma, mention, task } = await notificationActors(page);
  // Greta writes in a separate browser. Nora stays signed in throughout both socket handshakes.
  const reader = await browser.newContext({ baseURL: ownPage().Origin });
  try {
    await gamma.signInAs('nora');
    await reader.addCookies(await page.context().cookies());
    await gamma.signInAs('greta');
    const inbox = await reader.newPage();
    const handshake = gate();
    let sockets = 0;
    await inbox.routeWebSocket('**/live?notifications=1', async (route) => {
      sockets++;
      await handshake.waits;
      route.connectToServer();
    });
    await inbox.goto('/' + gamma.slug + '/notifications');
    const bell = (count: number) =>
      inbox.getByRole('link', { name: `Notifications, ${count} unread` });
    const rows = inbox
      .getByRole('list', { name: 'Unread' })
      .getByRole('link', { name: new RegExp(task.title) });
    await expect(bell(0)).toBeVisible();
    await expect(inbox.getByText('You’re all caught up.')).toBeVisible();
    await mention();
    const subscriptions = sockets;
    expect(subscriptions).toBeGreaterThan(0);
    handshake.open();
    // The write happened before there was any subscription. No second event or reload helps.
    await expect(bell(1)).toBeVisible();
    await expect(rows).toHaveCount(1);

    const release = gate();
    const stale = ['**/notifications/count', '**/notifications?unread=1'].map((url) => ({
      url,
      captured: gate(),
      settled: gate(),
    }));
    for (const { url, captured, settled } of stale) {
      let first = true;
      await inbox.route(url, async (route) => {
        if (!first) return route.continue();
        first = false;
        const response = await route.fetch();
        captured.open();
        await release.waits;
        await route.fulfill({ response });
        settled.open();
      });
    }
    await mention();
    await Promise.all(stale.map(({ captured }) => captured.waits));
    await mention();
    await expect(bell(3)).toBeVisible();
    await expect(rows).toHaveCount(3);
    release.open();
    await Promise.all(stale.map(({ settled }) => settled.waits));
    await inbox.evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              resolve();
            });
          });
        }),
    );
    await expect(bell(3)).toBeVisible();
    await expect(rows).toHaveCount(3);
    expect(sockets).toBe(subscriptions);
  } finally {
    await reader.close();
  }
});

test('Opening a notification keeps the keyboard through failure and retry @phone', async ({
  page,
}) => {
  const { gamma, task, mention } = await notificationActors(page);
  await mention();
  await gamma.signInAs('nora');
  await page.goto('/' + gamma.slug + '/notifications');
  const row = page.getByRole('list', { name: 'Unread' }).getByRole('link');
  const pending = page.getByRole('heading', { name: 'Opening notification…' });
  const failed = page.getByRole('heading', { name: 'This notification could not be opened' });
  const retry = page.getByRole('button', { name: 'Try again' });
  const bell = page.getByRole('banner').getByRole('link');
  const url = '**/notifications/*/read';
  let held = await holdAnswers(page, url);
  await row.focus();
  await page.keyboard.press('Enter');
  await held.requested;
  await expect(pending).toBeFocused();
  held.answer(false);
  await expectFocusThenTab(failed, retry);
  held = await holdAnswers(page, url);
  await page.keyboard.press('Enter');
  await held.requested;
  await expect(pending).toBeFocused();
  await bell.focus();
  held.answer(false);
  await expect(failed).toBeVisible();
  await expectFocusThenTab(bell, retry);
  held = await holdAnswers(page, url);
  await page.keyboard.press('Enter');
  await held.requested;
  await expect(pending).toBeFocused();
  held.answer(true);
  await expectFocusThenTab(
    page.getByRole('heading', { name: task.title }),
    page.getByRole('button', { name: 'Claim task' }),
  );
});

test('Moving away while opening a notification keeps the chosen focus or page @phone', async ({
  page,
}) => {
  const { gamma, task, mention } = await notificationActors(page);
  await mention();
  await mention();
  await mention();
  await gamma.signInAs('nora');
  await page.goto('/' + gamma.slug + '/notifications');
  const rows = page.getByRole('list', { name: 'Unread' }).getByRole('link');
  const bell = page.getByRole('banner').getByRole('link');
  const url = '**/notifications/*/read';
  const abandoned = await holdAnswers(page, url);
  await rows.first().press('Enter');
  await abandoned.requested;
  await bell.press('Enter');
  await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeFocused();
  abandoned.answer(true);
  await expect(rows).toHaveCount(2);
  await expect(page).toHaveURL('/' + gamma.slug + '/notifications');

  // Focus can move while the read is pending or later, while the destination itself loads.
  for (const moveDuring of ['read', 'task']) {
    const held = await holdAnswers(page, url);
    await rows.first().press('Enter');
    await held.requested;
    const tasks = await holdAnswers(page, '**/tasks');
    if (moveDuring === 'read') await bell.focus();
    held.answer(true);
    await tasks.requested;
    if (moveDuring === 'task') await bell.focus();
    await expect(bell).toBeFocused();
    tasks.answer(true);
    await expect(page.getByRole('heading', { name: task.title })).toBeVisible();
    await expectFocusThenTab(bell, page.getByRole('button', { name: 'Claim task' }));
    if (moveDuring === 'read') await bell.press('Enter');
  }
});

test('a delayed notification module keeps keyboard focus and reload recovers its failed download @phone', async ({
  page,
}) => {
  const { gamma, task, mention } = await notificationActors(page);
  await mention();
  await gamma.signInAs('nora');
  await page.goto('/' + gamma.slug + '/notifications');
  const row = page.getByRole('list', { name: 'Unread' }).getByRole('link');
  const bookmark = await row.getAttribute('href');
  if (!bookmark) throw new Error('Missing notification link');
  const path = '**/src/notifications/open-notification.tsx*';
  const held = await holdAnswers(page, path);
  try {
    await row.press('Enter');
    await held.requested;
    await expect(page.getByRole('heading', { name: 'Opening notification…' })).toBeFocused();
    held.answer(false);
    await expectFocusThenTab(
      page.getByRole('heading', { name: 'This notification could not be opened' }),
      page.getByRole('button', { name: 'Reload page' }),
    );
  } finally {
    held.answer(true);
    await page.unroute(path);
  }
  await page.getByRole('button', { name: 'Reload page' }).press('Enter');
  await expect(page.getByRole('heading', { name: task.title })).toBeVisible();
  await expect(page.getByRole('banner').getByRole('link')).toHaveAccessibleName(
    'Notifications, 0 unread',
  );
  await page.goBack();
  await expect(page).toHaveURL('/' + gamma.slug + '/notifications');
  await expect(page.getByText('You’re all caught up.')).toBeVisible();
  expect((await page.request.delete('/api/session', { headers: ownPage() })).status()).toBe(204);
  const signedOut = await page.context().newPage();
  try {
    await signedOut.goto(bookmark);
    await expect(signedOut).toHaveURL('/');
    await expect(signedOut.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
  } finally {
    await signedOut.close();
  }
});
