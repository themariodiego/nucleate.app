import { meSchema, playbooksSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith, names } from './support/gamma';
import { holdAnswers } from './support/keyboard';
import { holdMemberResponse } from './support/member-tab';

// The guide reader records onboarding through a separate /playbooks/:id/read endpoint.
const isNotificationRead = (url: string) =>
  /\/notifications\/[^/]+\/read$/.test(new URL(url).pathname);

test('Home opens the guide in its existing history entry and a delayed suggestion read respects Back @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const id = crypto.randomUUID();
  await gamma.send('POST', gamma.at + '/playbooks', {
    id,
    content: {
      title: 'Prepare the seats',
      category: 'Events',
      purpose: 'Welcome guests.',
      body: 'Open the room.',
    },
  });
  await gamma.signInAs('nora');
  await gamma.send(
    'PUT',
    gamma.at + '/playbooks/' + id + '/suggestions',
    { id: crypto.randomUUID(), body: 'Leave an aisle clear.' },
    204,
  );
  await gamma.signInAs('greta');
  const home = '/' + gamma.slug + '/home';
  const guide = '/' + gamma.slug + '/playbooks/' + id;
  await page.goto(home);
  const link = page.getByRole('link', { name: /suggested a change to.*Prepare the seats/ });
  await expect(link).toHaveAttribute('href', new RegExp('^' + guide + '#notice=.+&recipient=.+$'));
  const path = '**/notifications/*/read';
  const abandoned = await holdAnswers(page, path);
  await link.click();
  await abandoned.requested;
  await expect(page.getByRole('heading', { name: 'Opening notification…' })).toBeVisible();
  const response = page.waitForResponse((r) => isNotificationRead(r.url()) && r.ok());
  await page.goBack();
  abandoned.answer(true);
  await response;
  await expect(link).toBeVisible();
  await expect(page).toHaveURL(home);
  // The write succeeded after leaving. Returning to that entry must use its recorded destination.
  let revisitedReads = 0;
  page.on('request', (r) => {
    if (isNotificationRead(r.url())) revisitedReads++;
  });
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Prepare the seats' })).toBeVisible();
  expect(revisitedReads).toBe(0);
  await page.goBack();
  await expect(link).toBeVisible();
  await page.unroute(path);
  const active = await holdAnswers(page, path);
  await link.press('Enter');
  await active.requested;
  await expect(page).toHaveURL(guide);
  // A read marks the notification. Opening the already-linked guide must not replace the entry
  // underneath an overlapping native Back traversal. The browser gives each replacement a new ID.
  const entry = () => page.evaluate(() => window.navigation.currentEntry?.id);
  const original = await entry();
  expect(original).toBeTruthy();
  active.answer(true);
  await expect(page.getByRole('heading', { name: 'Prepare the seats' })).toBeFocused();
  expect(await entry()).toBe(original);
  await page.goBack();
  await expect(link).toBeVisible();
  await expect(page).toHaveURL(home);
});

test('A changed sign-in refuses the original notice without recording a receipt @phone', async ({
  page,
  hasTouch,
}) => {
  // The unowned welcome guide sends the same suggestion to each active lead.
  const gamma = await gammaWith(page, { carl: 'lead', nora: 'member' });
  const [welcome] = playbooksSchema.parse(
    await (await gamma.send('GET', gamma.at + '/playbooks')).json(),
  );
  if (!welcome) throw new Error('Missing welcome guide');
  await gamma.signInAs('nora');
  await gamma.send(
    'PUT',
    gamma.at + '/playbooks/' + welcome.id + '/suggestions',
    { id: crypto.randomUUID(), body: 'Leave an aisle clear.' },
    204,
  );
  const counts = async (): Promise<unknown> =>
    (await gamma.send('GET', gamma.at + '/notifications/count')).json();
  await gamma.signInAs('greta');
  await page.goto('/' + gamma.slug + '/notifications');
  const row = page.getByRole('list', { name: 'Unread' }).getByRole('link');
  const openRowInNewTab = async (switchBeforeLoad = false) => {
    const href = await row.evaluate((anchor: HTMLAnchorElement) => anchor.href);
    const memberPath = gamma.at + '/me';
    const releaseKey = 'popup-account-' + gamma.slug;
    if (switchBeforeLoad) {
      // Change accounts after the native activation but before the popup asks who is signed in.
      // Intercepting its document can strand Chromium's module imports on a blank page.
      await page.context().addInitScript(
        ({ href, memberPath, releaseKey }) => {
          if (location.href !== href) return;
          const switched = new Promise<void>((resolve) => {
            if (localStorage.getItem(releaseKey)) {
              resolve();
              return;
            }
            const resume = (event: StorageEvent) => {
              if (event.key !== releaseKey || !event.newValue) return;
              window.removeEventListener('storage', resume);
              resolve();
            };
            window.addEventListener('storage', resume);
          });
          const send = window.fetch.bind(window);
          window.fetch = async (resource, init) => {
            if (resource === memberPath) {
              await switched;
              window.fetch = send;
            }
            return send(resource, init);
          };
        },
        { href, memberPath, releaseKey },
      );
    }
    // Chromium can deliver the popup's first response before Playwright knows its frame.
    // The same-origin Referer identifies the notice document even while its tab is opening.
    const account = page.context().waitForEvent('response', {
      predicate: async (reply) =>
        new URL(reply.url()).pathname === memberPath &&
        (await reply.request().headerValue('referer')) === href,
    });
    const opened = page.context().waitForEvent('page');
    if (hasTouch) {
      // The phone has no middle button. Open the rendered anchor's URL in a fresh document.
      const tab = await page.context().newPage();
      await tab.goto(href, { waitUntil: 'commit' });
    } else {
      await row.click({ button: 'middle' });
    }
    if (switchBeforeLoad) {
      // Release from the already-running opener. A native popup can be loading before
      // Playwright announces its Page, so it must not call into the test runner to make progress.
      await gamma.signInAs('carl');
      await page.evaluate((key) => {
        localStorage.setItem(key, 'ready');
      }, releaseKey);
    }
    // A native popup can initially be blank and in the background. Select it as a reader would.
    const tab = await opened;
    await tab.bringToFront();
    const reply = await account;
    const documentAddress = await tab.evaluate(
      () => performance.getEntriesByType('navigation')[0]?.name,
    );
    expect(await reply.request().headerValue('referer')).toBe(documentAddress);
    expect(meSchema.parse(await reply.json()).member.name).toBe(names.carl);
    return tab;
  };
  await expect(row).toBeVisible();
  const native = await openRowInNewTab(true);
  await expect(
    native.getByRole('heading', { name: 'This notification could not be opened' }),
  ).toBeVisible();
  expect(
    await native.evaluate(() =>
      Object.keys(sessionStorage).filter((key) => key.startsWith('notification-read:')),
    ),
  ).toEqual([]);
  await expect(counts()).resolves.toEqual({ count: 1 });
  await gamma.signInAs('greta');
  await expect(counts()).resolves.toEqual({ count: 1 });
  // A bookmarked older link without a recipient must never take its owner from the new session.
  const old = new URL(native.url());
  old.search = '';
  old.hash = '';
  await native.goto(old.href);
  await expect(native.getByRole('link', { name: 'Open Notifications' })).toBeVisible();
  await expect(counts()).resolves.toEqual({ count: 1 });
  await native.close();
  // Returning from the other tab may have already covered Greta's inbox. Start the
  // independent keyboard case with her verified notice rendered and focused again.
  await page.bringToFront();
  await page.reload();
  await expect(row).toBeVisible();
  await row.focus();
  const refresh = await holdMemberResponse(page, gamma.at + '/notifications?unread=1', 'GET', {
    beforeCommit: true,
  });
  try {
    // Activate before the background inbox refresh can report the changed sign-in.
    await gamma.signInAs('carl');
    const refused = page.waitForResponse((r) => isNotificationRead(r.url()));
    await row.press('Enter');
    expect((await refused).status()).toBe(412);
  } finally {
    await refresh.remove();
  }
  await expect(
    page.getByRole('heading', { name: 'This notification could not be opened' }),
  ).toBeVisible();
  const receipts = () =>
    page.evaluate(() =>
      Object.keys(sessionStorage).filter((key) => key.startsWith('notification-read:')),
    );
  expect(await receipts()).toEqual([]);
  await expect(counts()).resolves.toEqual({ count: 1 });
  await page.reload();
  await expect(
    page.getByRole('heading', { name: 'This notification could not be opened' }),
  ).toBeVisible();
  await expect(counts()).resolves.toEqual({ count: 1 });
  expect(await receipts()).toEqual([]);
  await gamma.signInAs('greta');
  await expect(counts()).resolves.toEqual({ count: 1 });
  await page.reload();
  await expect(page).toHaveURL('/' + gamma.slug + '/playbooks/' + welcome.id);
  await expect(counts()).resolves.toEqual({ count: 0 });
  expect(await receipts()).toHaveLength(1);
  await gamma.signInAs('carl');
  await expect(counts()).resolves.toEqual({ count: 1 });
  await page.goto('/' + gamma.slug + '/notifications');
  const current = await openRowInNewTab();
  await expect(current).toHaveURL('/' + gamma.slug + '/playbooks/' + welcome.id);
  await expect(counts()).resolves.toEqual({ count: 0 });
  await current.close();
});
