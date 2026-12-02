import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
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

for (const held of ['signup', 'calendar']) {
  test(`Registration closes on the open page at the start instant with focus on ${held} @phone`, async ({
    page,
    as,
  }) => {
    await as('alpha.member1');
    const result = await page.request.get(endpoint);
    const event = (await result.json()) as { startsAt: string };
    const starts = Date.parse(event.startsAt);
    await page.clock.install({ time: new Date(starts - 60_000) });
    await page.goto(path);
    const calendar = page.getByRole('button', { name: 'Add to calendar' });
    const button = signup(page);
    await button.focus();
    if (held === 'calendar') await calendar.focus();
    await page.clock.pauseAt(new Date(starts - 1));
    expect(await page.evaluate(() => Date.now())).toBe(starts - 1);
    await expect(button).toBeVisible();
    await page.clock.fastForward(1);
    const closed = page.getByText('Signups are closed.', { exact: true });
    await expect(closed).toBeVisible();
    await expect(button).toHaveCount(0);
    await expect(page.getByText(/places? left/)).toHaveCount(0);
    await expect(held === 'signup' ? closed : calendar).toBeFocused();
  });
}

for (const replaced of [false, true]) {
  test(`A foreground check after a held recovery read verifies the ${replaced ? 'replacement account' : 'returning owner'} @phone`, async ({
    page,
    as,
  }) => {
    await as('alpha.lead');
    await page.goto(path);
    const attendee = page.getByText('Aksel Example', { exact: true });
    await expect(attendee).toBeVisible();
    let armed!: (held: Awaited<ReturnType<typeof holdMemberResponse>>) => void;
    const recovery = new Promise<Awaited<ReturnType<typeof holdMemberResponse>>>((resolve) => {
      armed = resolve;
    });
    await page.route(endpoint + '/signup', async (write) => {
      armed(await holdMemberResponse(page, endpoint, 'GET'));
      await write.abort();
    });
    await signup(page).press('Enter');
    const old = await recovery;
    expect(await old.held).toBe(200);
    old.letNewThrough();
    const calendar = page.getByRole('button', { name: 'Add to calendar' });
    await calendar.focus();
    try {
      await returnToMemberTab(page, {
        url: endpoint,
        ...(replaced && { switchAccount: { name: 'Agnes Example', chapter: 'alpha' } }),
        covered: async () => {
          await expect(attendee).toHaveCount(0);
        },
        whileHeld: async () => {
          old.release();
          await old.delivered;
        },
      });
    } finally {
      old.release();
      await old.remove();
    }
    if (replaced) {
      await expect(page.getByRole('button', { name: 'Reload page' })).toBeFocused();
      await expect(attendee).toHaveCount(0);
    } else {
      await expect(attendee).toBeVisible();
      await expect(calendar).toBeFocused();
    }
  });
}

test('Checking a lost signup response keeps its focused action and calendar in place @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto(path);
  const button = signup(page);
  await button.focus();
  const calendar = page.getByRole('button', { name: 'Add to calendar' });
  const top = (control: typeof button) =>
    control.evaluate((node) => node.getBoundingClientRect().top + window.scrollY);
  const original = [await top(button), await top(calendar)];
  await page.route(endpoint + '/signup', (route) => route.abort());
  await button.press('Enter');
  await expect(page.getByRole('alert')).toHaveText(
    'The change could not be confirmed. We checked your signup again.',
  );
  await expect(button).toBeFocused();
  expect([await top(button), await top(calendar)]).toEqual(original);
});
