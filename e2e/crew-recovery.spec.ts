import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { workshop } from './support/crew-workshop';

test('a budget retry keeps the original line after its reply is lost @phone', async ({ page }) => {
  const { visit } = await workshop(page);
  await visit('nora');
  await page.getByLabel('Budget item').fill('Stationery');
  await page.getByLabel('Planned (DKK)').fill('10');
  await page.getByLabel('Spent (DKK)').fill('1.111');
  const save = page.getByRole('button', { name: 'Add budget line' });
  await save.press('Enter');
  await expect(page.getByLabel('Spent (DKK)')).toBeFocused();
  await page.getByLabel('Spent (DKK)').fill('3.10');
  await page.route(
    '**/events/crew-workshop/crew',
    async (route) => {
      expect((await route.fetch()).status()).toBe(200);
      await route.abort();
    },
    { times: 1 },
  );
  await save.press('Enter');
  await expect(page.getByRole('alert')).toBeFocused();
  await expect(page.getByLabel('Budget item')).toHaveValue('Stationery');
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  const line = page.getByRole('listitem').filter({ hasText: 'Stationery' });
  await expect(line).toHaveCount(1);
  await expect(page.getByLabel('Budget item')).toBeFocused();
  await page.getByRole('button', { name: 'Edit Stationery' }).press('Enter');
  await page.getByLabel('Spent (DKK)').fill('205');
  await page.getByRole('button', { name: 'Save changes' }).press('Enter');
  await expect(page.getByText('DKK 5.00 over', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('return from sign-in as the same member, or reopen safely for another @phone', async ({
  page,
}) => {
  const { visit, signInAs } = await workshop(page);
  await visit('nora');
  const role = page.getByLabel('Role name');
  await role.fill('Greeter');
  await page.context().clearCookies();
  await page.getByRole('button', { name: 'Add role' }).press('Enter');
  await expect(page.getByRole('alert')).toBeFocused();
  await expect(page.getByRole('link', { name: 'Sign in in a new tab' })).toHaveAttribute(
    'target',
    '_blank',
  );
  await expect(role).toHaveCount(0);
  await expect(page.getByText('DKK 200.00 approved', { exact: true })).toHaveCount(0);
  await signInAs('nora');
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(role).toBeFocused();
  await expect(page.getByText('Greeter', { exact: true })).toBeVisible();
  await role.fill('Another role');
  await signInAs('carl');
  await page.getByRole('button', { name: 'Add role' }).press('Enter');
  await expect(page.getByRole('alert')).toBeFocused();
  await page.getByRole('link', { name: 'Reopen event' }).press('Enter');
  await expect(role).toHaveCount(0);
  await expect(page.getByText('Another role', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Greeter', { exact: true })).toBeVisible();
});

test('role and budget drafts survive reload only for their event owner @phone', async ({
  page,
}) => {
  const { visit } = await workshop(page);
  await visit('nora');
  await page.getByLabel('Role name').fill('Evening host');
  await page.getByLabel('Budget item').fill('Room supplies');
  await page.getByLabel('Planned (DKK)').fill('10.2');
  await page.reload();
  await expect(page.getByLabel('Role name')).toHaveValue('Evening host');
  await expect(page.getByLabel('Planned (DKK)')).toHaveValue('10.2');
  await visit('carl');
  await expect(page.getByText('Room supplies', { exact: true })).toHaveCount(0);
  await visit('nora');
  await expect(page.getByLabel('Budget item')).toHaveValue('Room supplies');
});
