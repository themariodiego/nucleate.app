import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';

const path = '/api/c/alpha/events/alpha-welcome/calendar';
const calendar = (page: Page) => page.getByRole('button', { name: 'Add to calendar' });

async function openEvent(page: Page) {
  await page.goto('/alpha/events');
  await page.getByRole('link', { name: 'Winter welcome evening' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Winter welcome evening' })).toBeFocused();
}

test('An expired session on an open event offers sign-in after the calendar request @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await openEvent(page);
  await page.context().clearCookies();
  const calendarAnswers: number[] = [];
  page.on('response', (response) => {
    if (response.url().endsWith(path)) calendarAnswers.push(response.status());
  });
  await calendar(page).press('Enter');
  await expect(page.getByRole('alert')).toContainText('Your session has ended.');
  expect(calendarAnswers).toEqual([401]);
  await expect(page.getByText('Winter welcome evening', { exact: true })).toHaveCount(0);
  await expect(calendar(page)).toBeFocused();
  await page.keyboard.press('Tab');
  const signIn = page.getByRole('link', { name: 'Sign in again' });
  await expect(signIn).toBeFocused();
  await signIn.press('Enter');
  await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
});

test('A temporary calendar failure can be retried from the same event @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await openEvent(page);
  await page.route(path, (route) => route.fulfill({ status: 503 }), { times: 1 });
  await calendar(page).press('Enter');
  await expect(page.getByRole('alert')).toContainText('The calendar file could not be downloaded.');
  await expect(calendar(page)).toBeFocused();
  const downloading = page.waitForEvent('download');
  await calendar(page).press('Enter');
  const file = await downloading;
  expect(file.suggestedFilename()).toBe('event.ics');
  expect(await file.failure()).toBeNull();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(calendar(page)).toBeFocused();
});
