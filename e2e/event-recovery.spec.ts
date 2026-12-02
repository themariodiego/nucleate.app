import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { desktop } from '../scripts/lib/screens.mjs';

test.beforeEach(async ({ page }, info) => {
  if (info.project.name === 'verify') await page.setViewportSize(desktop.viewport);
});

const path = '/alpha/events/alpha-welcome';
const endpoint = '/api/c' + path;
const signup = (page: Page) => page.getByRole('button', { name: 'Sign up', exact: true });
async function closeRegistration(page: Page, waiting = false) {
  const response = await page.request.get(endpoint);
  expect(response.ok()).toBe(true);
  const event = (await response.json()) as object;
  const closed = { ...event, signupOpen: false, ...(waiting && { signup: 'waiting' }) };
  await page.route(endpoint, (route) => route.fulfill({ json: closed }));
}

for (const trigger of ['refresh', 'submit', 'elsewhere'] as const) {
  test(`Closing registration on ${trigger} preserves the intended keyboard position @phone`, async ({
    page,
    as,
  }) => {
    await as('alpha.member1');
    await page.goto(path);
    const button = signup(page);
    await button.focus();
    const calendar = page.getByRole('button', { name: 'Add to calendar' });
    if (trigger === 'elsewhere') await calendar.focus();
    if (trigger === 'submit') {
      await page.route(endpoint + '/signup', async (route) => {
        await closeRegistration(page);
        await route.fulfill({ status: 409 });
      });
      await button.press('Enter');
    } else {
      await closeRegistration(page);
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    }
    const closed = page.getByText('Signups are closed.', { exact: true });
    await expect(closed).toBeVisible();
    await expect(trigger === 'elsewhere' ? calendar : closed).toBeFocused();
  });
}

test('An unavailable event hands the signup keyboard to All events @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto(path);
  await page.route(endpoint + '/signup', (route) => route.fulfill({ status: 404 }));
  await signup(page).press('Enter');
  await expect(page.getByRole('heading', { name: 'This event is unavailable' })).toBeVisible();
  const back = page.getByRole('link', { name: 'All events' });
  await expect(back).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/alpha/events');
});

test('A failed reconciliation keeps Retry until the member chooses it @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto(path);
  let reads = 0;
  await page.route(endpoint + '/signup', async (route) => {
    await page.route(endpoint, async (read) => {
      reads++;
      if (reads === 1) await read.fulfill({ status: 503 });
      else await read.continue();
    });
    await route.abort();
  });
  await signup(page).press('Enter');
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeFocused();
  await retry.press('Enter');
  await expect(signup(page)).toBeFocused();
  expect(reads).toBe(2);
});

test('A waiting member reads the outcome of closed registration @phone', async ({ page, as }) => {
  await as('alpha.member1');
  await closeRegistration(page, true);
  await page.goto(path);
  await expect(page.getByText('The waiting list closed before you got a place.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Leave waiting list' })).toHaveCount(0);
});

test('Moving to the chapter navigation during signup keeps its keyboard focus @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto(path);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(endpoint + '/signup', async (route) => {
    await gate;
    await route.fulfill({ status: 404 });
  });
  const button = signup(page);
  await button.press('Enter');
  await expect(button).toHaveAttribute('aria-busy', 'true');
  const home = page
    .getByRole('link', { name: 'Home', exact: true })
    .filter({ visible: true })
    .first();
  try {
    await home.focus();
  } finally {
    release();
  }
  await expect(page.getByRole('heading', { name: 'This event is unavailable' })).toBeVisible();
  await expect(home).toBeFocused();
});
