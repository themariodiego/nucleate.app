import { playbooksSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdAnswers } from './support/keyboard';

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
  await expect(link).toHaveAttribute('href', guide);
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
  const openRowInNewTab = async () => {
    if (hasTouch) {
      // The phone has no middle button. Open the rendered anchor's URL in a fresh document.
      const href = await row.evaluate((anchor: HTMLAnchorElement) => anchor.href);
      const tab = await page.context().newPage();
      await tab.goto(href);
      return tab;
    }
    const opened = page.context().waitForEvent('page');
    await row.click({ button: 'middle' });
    return opened;
  };
  await expect(row).toBeVisible();
  await gamma.signInAs('carl');
  const native = await openRowInNewTab();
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
  await gamma.signInAs('carl');
  const read = () => page.waitForResponse((r) => isNotificationRead(r.url()));
  const refused = read();
  await row.press('Enter');
  expect((await refused).status()).toBe(412);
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
