import { holdAnswers } from './support/keyboard';
import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';

const path = '/alpha/events/alpha-welcome';
// Fix the order at the server boundary: the tab has chosen the action before its session
// changes. Forward its exact method and body using the new shared cookie jar. A focus read
// cannot replace the button before the write under test, and the chapter still decides it.
async function changeSessionBeforeWrite(page: Page, change: () => Promise<void>, expected: number) {
  await page.route(
    '/api/c/alpha/events/alpha-welcome/signup',
    async (route) => {
      await change();
      const request = route.request();
      const response = await page.request.fetch(request.url(), {
        method: request.method(),
        headers: { Origin: new URL(request.url()).origin, 'Content-Type': 'application/json' },
        data: request.postData() ?? '',
      });
      expect(response.status()).toBe(expected);
      await route.fulfill({ response });
    },
    { times: 1 },
  );
}

test('An expired session offers sign-in from the attempted signup @phone', async ({
  page,
  as,
  context,
}) => {
  await as('alpha.member1');
  await page.goto(path);
  const join = page.getByRole('button', { name: 'Sign up', exact: true });
  await expect(join).toBeVisible();
  await changeSessionBeforeWrite(page, () => context.clearCookies(), 401);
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
  await changeSessionBeforeWrite(page, () => as('alpha.member3'), 412);
  await page.getByRole('button', { name: 'Sign up', exact: true }).press('Enter');
  const reload = page.getByRole('button', { name: 'Reload page' });
  await expect(reload).toBeFocused();
  await expect(roster).toHaveCount(0);
  await reload.press('Enter');
  await expect(page.getByRole('button', { name: 'Sign up', exact: true })).toBeVisible();
  await expect(roster).toHaveCount(0);
});

for (const replaced of [false, true]) {
  test(`Returning to an event conceals the owner roster until ${replaced ? 'the replacement account is identified' : 'the same owner is verified'} @phone`, async ({
    page,
    as,
    context,
  }) => {
    await as('alpha.lead');
    await page.goto(path);
    const roster = page.getByText('Aksel Example', { exact: true });
    await expect(roster).toBeVisible();
    const action = page.getByRole('button', { name: 'Sign up', exact: true });
    await action.focus();
    const other = await context.newPage();
    await other.goto('/demo');
    const replacement = other.getByRole('button', { name: 'Agnes Example, member' });
    await expect(replacement).toBeVisible();
    // Headless tabs share cookies, but do not switch window focus like a headed browser.
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    if (replaced) {
      await replacement.click();
      await expect(other).toHaveURL('/alpha/home');
      await expect(
        other
          .getByRole('main')
          .getByText('You are signed in as Agnes Example, a member of Alpha.', { exact: true }),
      ).toBeVisible();
    }
    const held = await holdAnswers(page, '/api/c/alpha/events/alpha-welcome');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await held.requested;
    try {
      await expect(roster).toHaveCount(0);
    } finally {
      held.answer(true);
    }
    if (replaced) {
      await expect(page.getByRole('button', { name: 'Reload page' })).toBeFocused();
      await expect(roster).toHaveCount(0);
    } else {
      await expect(roster).toBeVisible();
      await expect(action).toBeFocused();
    }
    await other.close();
  });
}
