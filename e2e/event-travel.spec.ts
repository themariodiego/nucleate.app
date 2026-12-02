import { expect } from '@playwright/test';
import { dayOf, timeOfDay, meSchema, profileSchema } from '@nucleate/shared';
import { test } from './support/evidence';
import { title, workshop } from './support/workshop';

test.use({ timezoneId: 'America/Los_Angeles' });

test('The same registration shows the current device time in the list and the detail @phone', async ({
  page,
  browser,
  context,
}) => {
  const { visit, slug, path, at, send } = await workshop(page);
  await visit('nora');
  await page.getByRole('button', { name: 'Sign up', exact: true }).press('Enter');
  await expect(page.getByText('You’re going.')).toBeVisible();
  await expect(page.getByText(/Los Angeles/)).toBeVisible();
  const { member } = meSchema.parse(await (await page.request.get(at + '/me')).json());
  expect(member.timeZone).toBeNull();
  const start = new Date((await page.locator('main time').first().getAttribute('datetime')) ?? '');
  const second = await browser.newContext({
    baseURL: new URL(page.url()).origin,
    storageState: await context.storageState(),
    timezoneId: 'Asia/Tokyo',
    viewport: page.viewportSize(),
  });
  try {
    const away = await second.newPage();
    await away.goto('/' + slug + '/events');
    const entry = away
      .getByRole('listitem')
      .filter({ has: away.getByRole('link', { name: title }) });
    const tokyo = dayOf(start, 'Asia/Tokyo') + ', ' + timeOfDay(start, 'Asia/Tokyo');
    expect(dayOf(start, 'America/Los_Angeles')).not.toBe(dayOf(start, 'Asia/Tokyo'));
    await expect(entry.locator('time')).toHaveText(tokyo);
    await entry.getByRole('link', { name: title }).press('Enter');
    await expect(away).toHaveURL(path);
    await expect(away.getByRole('button', { name: 'Cancel signup' })).toBeVisible();
    await expect(away.locator('main time').first()).toHaveText(tokyo);
    await expect(away.getByText(/Tokyo/)).toBeVisible();
    // Saving a profile zone overrides the clocks of both devices.
    await send('PUT', at + '/me', profileSchema.parse({ ...member, timeZone: 'Pacific/Auckland' }));
    await away.reload();
    await expect(away.getByText(/Auckland/)).toBeVisible();
    await expect(away.locator('main time').first()).toHaveText(
      dayOf(start, 'Pacific/Auckland') + ', ' + timeOfDay(start, 'Pacific/Auckland'),
    );
  } finally {
    await second.close();
  }
});

test('Leaving an event waiting list confirms the place was given up @phone', async ({ page }) => {
  const { visit } = await workshop(page);
  await visit('greta');
  await page.getByRole('button', { name: 'Sign up', exact: true }).click();
  await expect(page.getByText('You’re going.')).toBeVisible();
  await visit('nora');
  await page.getByRole('button', { name: 'Join waiting list' }).press('Enter');
  await page.getByRole('button', { name: 'Leave waiting list' }).press('Enter');
  await expect(page.getByText('You left the waiting list.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join waiting list' })).toBeFocused();
});
