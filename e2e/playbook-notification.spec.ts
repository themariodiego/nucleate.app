import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdAnswers } from './support/keyboard';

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
  const response = page.waitForResponse((r) => r.url().endsWith('/read') && r.ok());
  await page.goBack();
  abandoned.answer(true);
  await response;
  await expect(link).toBeVisible();
  await expect(page).toHaveURL(home);
  // The write succeeded after leaving. Returning to that entry must use its recorded destination.
  let revisitedReads = 0;
  page.on('request', (r) => {
    if (r.url().endsWith('/read')) revisitedReads++;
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
