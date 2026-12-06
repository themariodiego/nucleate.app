import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { holdAnswers } from './support/keyboard';

test('The proposal list, form and reviewed detail reserve their controls and text as they load @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  for (const [path, ready] of [
    ['', 'Your proposals'],
    ['/new', 'Propose an event'],
    ['/alpha-lab', 'Open lab afternoon'],
  ] as const) {
    const api = '/api/c/alpha/proposals' + (path === '/new' ? '' : path);
    const held = await holdAnswers(page, api);
    await page.goto('/alpha/events/proposals' + path);
    await held.requested;
    const card = page.locator('main > .rounded-card');
    const height = () => card.evaluate((e) => e.getBoundingClientRect().height);
    await expect(card).toHaveAttribute('aria-busy', 'true');
    const waiting = await height();
    held.answer(true);
    await expect(card.getByRole('heading', { name: ready, exact: true })).toBeVisible();
    // A real name or value can wrap onto another line.
    expect(Math.abs((await height()) - waiting), path || 'list').toBeLessThan(26);
    await page.unroute(api);
  }
});

test('The estimate explains currency precision and the member can read a long title and audience @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await page.goto('/alpha/events/proposals/new');
  for (const label of ['Title', 'Who is it for?']) {
    const field = page.getByLabel(label, { exact: true });
    await field.fill('A long description '.repeat(8).trim());
    expect(
      await field.evaluate(
        (e) => e.scrollWidth <= e.clientWidth && e.scrollHeight <= e.clientHeight + 1,
      ),
    ).toBe(true);
  }
  await page.getByLabel('Budget estimate (DKK)').fill('100.123');
  await page.getByRole('button', { name: 'Submit proposal' }).click();
  await expect(page.getByRole('alert').filter({ hasText: '2 decimal places' })).toContainText(
    '12.50',
  );
});

test('The estimate explains the chapter maximum and the focused proposal link clears its status @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto('/alpha/events/proposals/new');
  await page.getByLabel('Budget estimate (DKK)').fill('10000000000.00');
  await page.getByRole('button', { name: 'Submit proposal' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /DKK.*9,999,999,999.99/ })).toBeVisible();
  await page.getByRole('link', { name: 'Your proposals' }).click();
  const link = page.getByRole('link', { name: 'Open lab afternoon' });
  await link.focus();
  expect(
    await link.evaluate((el) => {
      const status = el.nextElementSibling;
      if (!status) return false;
      const ring = getComputedStyle(el);
      return (
        status.getBoundingClientRect().top - el.getBoundingClientRect().bottom >
        parseFloat(ring.outlineWidth) + parseFloat(ring.outlineOffset)
      );
    }),
  ).toBe(true);
});
