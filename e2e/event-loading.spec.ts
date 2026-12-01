import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { holdAnswers } from './support/keyboard';

test('The event list and detail reserve their space, and the detail can recover from a failed read @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  const card = page.getByRole('main').locator(':scope > .rounded-card');
  const height = () => card.evaluate((element) => element.getBoundingClientRect().height);
  for (const route of ['events', 'events/alpha-welcome']) {
    const path = `/api/c/alpha/${route}`;
    const held = await holdAnswers(page, path);
    await page.goto(`/alpha/${route}`);
    await held.requested;
    await expect(card.locator('[aria-busy="true"]')).toBeVisible();
    const waiting = await height();
    const detail = route.endsWith('alpha-welcome');
    held.answer(!detail);
    if (detail) {
      await expect(card.getByText('This event could not be loaded.')).toBeVisible();
      await page.unroute(path);
      await card.getByRole('button', { name: 'Try again' }).click();
    }
    await expect(card.getByText('Winter welcome evening', { exact: true })).toBeVisible();
    // The title and description are variable. Allow one line of body text to wrap differently.
    expect(Math.abs((await height()) - waiting)).toBeLessThan(27);
  }
});
