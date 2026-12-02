import { expect } from '@playwright/test';
import { test } from './support/evidence';

const path = '/alpha/events/alpha-welcome';
test('An expired session offers sign-in from the attempted signup @phone', async ({
  page,
  as,
  context,
}) => {
  await as('alpha.member1');
  await page.goto(path);
  const join = page.getByRole('button', { name: 'Sign up', exact: true });
  await expect(join).toBeVisible();
  await context.clearCookies();
  await join.press('Enter');
  const signIn = page.getByRole('link', { name: 'Sign in again' });
  await expect(signIn).toBeFocused();
  await expect(page.getByRole('alert')).toContainText('Your session has ended.');
  await signIn.press('Enter');
  await expect(page.getByRole('heading', { name: 'Sign in to your chapter' })).toBeVisible();
});

test('A replaced owner session cannot write from its old event or reopen its roster @phone', async ({
  page,
  as,
}) => {
  await as('alpha.lead');
  await page.goto(path);
  const roster = page.getByRole('heading', { name: 'Who’s coming' });
  await expect(roster).toBeVisible();
  await as('alpha.member3');
  await page.getByRole('button', { name: 'Sign up', exact: true }).press('Enter');
  const reload = page.getByRole('button', { name: 'Reload page' });
  await expect(reload).toBeFocused();
  await expect(roster).toHaveCount(0);
  await reload.press('Enter');
  await expect(page.getByRole('button', { name: 'Sign up', exact: true })).toBeVisible();
  await expect(roster).toHaveCount(0);
});
