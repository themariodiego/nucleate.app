import { setTimeout as delay } from 'node:timers/promises';
import { publicationSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { desktop, phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';

const fixtures = {
  alpha: {
    task: 'Finish the welcome guide',
    event: 'Winter welcome evening',
    session: 'Outline the welcome talk',
    joined: 'Agnes Example',
    older: 'Plan the autumn workshop',
  },
  beta: {
    task: 'Finish the open house guide',
    event: 'Spring open house',
    session: 'Prepare the open house',
    joined: 'Bo Sample',
    older: 'Review the spring programme',
  },
};
const rows = (page: Page) => page.getByRole('list', { name: 'Feed' }).getByRole('listitem');
const more = (page: Page) => page.getByRole('button', { name: 'Older entries' });

async function see(row: Locator) {
  await row.scrollIntoViewIfNeeded();
  return closeUp(row);
}

async function home(page: Page, chapter = 'alpha') {
  await page.setViewportSize({ width: 390, height: 750 });
  await page.goto(`/${chapter}/home`);
  await expect(rows(page).first()).toBeVisible();
}

async function readAll(page: Page) {
  while (await more(page).count()) {
    const count = await rows(page).count();
    await more(page).scrollIntoViewIfNeeded();
    await expect.poll(async () => (await rows(page).count()) > count).toBe(true);
  }
}

test('AC1: Home lists four kinds of chapter news, newest first', async ({ page, as }) => {
  await as('alpha.member1');
  await home(page);
  await readAll(page);
  for (const [label, name] of [
    ['Approved work', fixtures.alpha.task],
    ['Published event', fixtures.alpha.event],
    ['Shared session', fixtures.alpha.session],
    ['New member', fixtures.alpha.joined],
  ] as const) {
    await test.step(label, async () => {
      const row = rows(page).filter({ has: page.getByRole('link', { name, exact: true }) });
      await expect(await see(row)).toBeVisible();
    });
  }
  for (const hidden of ['Private planning notes', 'Draft event proposal']) {
    await expect(rows(page).filter({ hasText: hidden })).toHaveCount(0);
  }
  const times = await rows(page)
    .locator('time')
    .evaluateAll((els) => els.map((el) => el.getAttribute('datetime') ?? ''));
  expect(times).toEqual([...times].sort().reverse());
});

test('AC2: every entry names who, what and when and opens its subject', async ({ page, as }) => {
  await as('alpha.member1');
  const { task, event, session, joined } = fixtures.alpha;
  const subjects = [
    [event, 'Asta Example published', '/alpha/publications/alpha-welcome'],
    [session, 'Alma Example shared', '/alpha/publications/alpha-outline'],
    [joined, 'joined the chapter', '/alpha/people/member-demo-alpha.member3'],
    [task, 'Anton Example finished', '/alpha/task/demo-alpha-finished'],
  ] as const;
  for (const [name, who, path] of subjects) {
    await home(page);
    await readAll(page);
    const row = rows(page).filter({ has: page.getByRole('link', { name, exact: true }) });
    await test.step(`Who, what and when: ${name}`, async () => {
      await expect(await see(row)).toContainText(who);
      await expect(row.locator('time')).toHaveText(/\d{2}:\d{2}/);
    });
    await test.step(`Open ${name}`, async () => {
      await row.getByRole('link').press('Enter');
      await expect(page).toHaveURL(path);
      const heading = page.getByRole('heading', { name, exact: true, level: 1 });
      await expect(await see(heading)).toBeVisible();
      await expect(heading).toBeFocused();
    });
  }
});

test('AC3: scrolling loads older entries and keeps the ones already shown', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await home(page);
  const first = rows(page).first().getByRole('link');
  const older = rows(page).filter({ hasText: fixtures.alpha.older });
  await test.step('The newest entries arrive first', async () => {
    await first.focus();
    await expect(await see(first)).toBeFocused();
    await expect(older).toHaveCount(0);
  });
  const initial = await rows(page).locator('a').allTextContents();
  await test.step('Scroll to the older workshop', async () => {
    await readAll(page);
    await expect(await see(older)).toBeVisible();
    expect((await rows(page).locator('a').allTextContents()).slice(0, initial.length)).toEqual(
      initial,
    );
    await expect(first).toBeFocused();
  });
  for (const retry of [false, true]) {
    await home(page);
    if (retry) await page.route('**/feed?before=*', (route) => route.abort(), { times: 1 });
    const count = await rows(page).count();
    await test.step(
      retry ? 'Retry and read the first older entry' : 'Read older entries with the keyboard',
      async () => {
        await more(page).press('Enter');
        if (retry) await page.getByRole('button', { name: 'Try again' }).press('Enter');
        const added = rows(page).nth(count).getByRole('link');
        await expect(await see(added)).toBeVisible();
        await expect(added).toBeFocused();
      },
    );
  }
});

test('AC4: members see only their own chapter’s activity', async ({ page, as }) => {
  for (const chapter of ['alpha', 'beta'] as const) {
    const other = chapter === 'alpha' ? 'beta' : 'alpha';
    await as(`${chapter}.member1`);
    await home(page, chapter);
    await readAll(page);
    for (const kind of ['task', 'event', 'session', 'joined', 'older'] as const) {
      const name = fixtures[chapter][kind];
      await test.step(`${chapter === 'alpha' ? 'Alpha' : 'Beta'} · ${name}`, async () => {
        const link = rows(page).getByRole('link', { name, exact: true });
        await expect(await see(link)).toBeVisible();
        await expect(rows(page).filter({ hasText: fixtures[other][kind] })).toHaveCount(0);
      });
    }
    // Check every destination, including every member and the publications on the last page.
    const destinations = await rows(page)
      .locator('a')
      .evaluateAll((links) => links.map((a) => a.getAttribute('href')));
    expect(destinations.sort()).toEqual(
      [
        `/${chapter}/task/demo-${chapter}-finished`,
        ...['welcome', 'outline', 'social', 'autumn'].map(
          (id) => `/${chapter}/publications/${chapter}-${id}`,
        ),
        ...['lead', 'coordinator', 'member1', 'member2', 'member3'].map(
          (id) => `/${chapter}/people/member-demo-${chapter}.${id}`,
        ),
      ].sort(),
    );
    expect((await page.request.get(`/api/c/${other}/feed`)).status()).toBe(404);
  }
});

test('Publication details fit a long byline on a phone', async ({ page, as }) => {
  await as('alpha.member1');
  await page.setViewportSize({ width: 390, height: 844 });
  const longName = 'W'.repeat(60);
  await page.route('**/feed/publications/alpha-welcome', async (route) => {
    const response = await route.fetch();
    const item = publicationSchema.parse(await response.json());
    await route.fulfill({ response, json: { ...item, by: { ...item.by, name: longName } } });
  });
  await page.goto('/alpha/publications/alpha-welcome');
  await expect(page.getByText(longName, { exact: false })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test('Back to feed takes the keyboard to the news after a delayed response', async ({
  page,
  as,
}) => {
  // This reader has a personal award with a task link of its own.
  await as('alpha.member2');
  let fail = false;
  await page.route('**/api/c/alpha/feed', async (route) => {
    await delay(450);
    if (fail) await route.fulfill({ status: 503 });
    else await route.continue();
  });
  const feed = page.getByRole('heading', { name: 'Feed', exact: true });
  for (const viewport of [phone.viewport, desktop.viewport]) {
    await page.setViewportSize(viewport);
    for (const retry of [false, true]) {
      fail = retry;
      await page.goto('/alpha/publications/alpha-private');
      await expect(
        page.getByRole('heading', { name: 'This item is unavailable', exact: true, level: 1 }),
      ).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: 'Back to feed' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL('/alpha/home#feed');
      await expect(feed).toBeFocused();
      if (retry) {
        await page.keyboard.press('Tab');
        await expect(page.getByRole('button', { name: 'Try again' })).toBeFocused();
        fail = false;
        await page.keyboard.press('Enter');
      }
      await expect(rows(page).first()).toBeVisible();
      await expect(feed).toBeFocused();
      await expect(feed).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
      await expect(
        page.getByRole('list', { name: 'Your XP' }).getByRole('link').first(),
      ).toBeVisible();
      const step = retry
        ? 'After retry, Tab reaches the first entry'
        : 'Tab reaches the first entry';
      await test.step(step, async () => {
        await page.keyboard.press('Tab');
        await expect(closeUp(rows(page).first().getByRole('link'))).toBeFocused();
        await caption(page, step, 'bottom');
      });
    }
  }
});

test('A failed publication gives the keyboard to the error, retry and recovered title', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  let fail = true;
  await page.route('**/feed/publications/alpha-welcome', async (route) => {
    await delay(450);
    if (fail) await route.fulfill({ status: 503 });
    else await route.continue();
  });
  for (const viewport of [phone.viewport, desktop.viewport]) {
    await page.setViewportSize(viewport);
    fail = true;
    await page.goto('/alpha/home');
    await rows(page).getByRole('link', { name: fixtures.alpha.event }).press('Enter');
    await expect(page).toHaveURL('/alpha/publications/alpha-welcome');
    const error = page.getByRole('heading', { level: 1, name: 'This item could not be loaded' });
    await test.step('The error heading receives focus', async () => {
      await expect(closeUp(error)).toBeFocused();
      await expect(error).toBeInViewport({ ratio: 1 });
      await expectNoAccessibilityViolations(page);
      await caption(page, 'The error heading receives focus', 'bottom');
    });
    await test.step('Tab from the error heading to Try again', async () => {
      await page.keyboard.press('Tab');
      await expect(closeUp(page.getByRole('button', { name: 'Try again' }))).toBeFocused();
      await caption(page, 'Tab from the error heading to Try again', 'bottom');
    });
    await test.step('Retry opens the publication at its title', async () => {
      fail = false;
      await page.keyboard.press('Enter');
      const title = page.getByRole('heading', { level: 1, name: fixtures.alpha.event });
      await expect(closeUp(title)).toBeFocused();
      await expect(title).toBeInViewport({ ratio: 1 });
      await expectNoAccessibilityViolations(page);
      await caption(page, 'Retry opens the publication at its title', 'bottom');
    });
  }
});
