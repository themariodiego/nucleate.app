import { taskSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { closeUp, test, type DemoPerson } from './support/evidence';
import { ownPage, written } from './support/gamma';

const event = 'Winter welcome evening';
const session = 'Outline the welcome talk';
const older = 'Plan the autumn workshop';
const joined = 'Agnes Example';
const rows = (page: Page) => page.getByRole('list', { name: 'Feed' }).getByRole('listitem');

async function see(row: Locator) {
  await row.scrollIntoViewIfNeeded();
  return closeUp(row);
}

/** Older demo entries can move beyond page one as other tests finish real tasks. */
async function findRow(page: Page, row: Locator) {
  const more = page.getByRole('button', { name: 'Older entries' });
  await expect(rows(page).first()).toBeAttached();
  while ((await row.count()) === 0 && (await more.count()) > 0) {
    const count = await rows(page).count();
    await more.scrollIntoViewIfNeeded();
    await expect
      .poll(async () => (await rows(page).count()) > count || (await more.count()) === 0)
      .toBe(true);
  }
  return see(row.first());
}

async function home(page: Page, chapter = 'alpha') {
  await page.setViewportSize({ width: 390, height: 750 });
  await page.goto(`/${chapter}/home`);
  await expect(page.getByRole('heading', { name: 'Feed' })).toBeVisible();
}

// Use the actual approval flow so the feed must pick up freshly finished work.
async function finish(page: Page, as: (person: DemoPerson) => Promise<void>, title: string) {
  await as('alpha.lead');
  const post = (path: string, data: unknown) =>
    page.request.post('/api/c/alpha/tasks' + path, { headers: ownPage(), data });
  const made = await post(
    '',
    written({ title, why: 'Welcome new members.', done: 'The guide is ready.', state: 'open' }),
  );
  expect(made.status()).toBe(201);
  const { id } = taskSchema.parse(await made.json());
  await as('alpha.member2');
  expect((await post(`/${id}/claim`, {})).status()).toBe(200);
  expect(
    (
      await post(`/${id}/submit`, {
        note: 'The guide is ready.',
        links: ['https://example.test/guide'],
      })
    ).status(),
  ).toBe(200);
  await as('alpha.lead');
  expect((await post(`/${id}/approve`, {})).status()).toBe(200);
  await as('alpha.member1');
  return id;
}

test('AC1: Home lists four kinds of chapter news, newest first', async ({ page, as }) => {
  const title = 'Finish the welcome guide';
  await finish(page, as, title);
  await home(page);
  for (const [label, words] of [
    ['Approved work', title],
    ['Published event', event],
    ['Shared session', session],
    ['New member', joined],
  ] as const) {
    await test.step(label, async () => {
      await expect(await findRow(page, rows(page).filter({ hasText: words }))).toContainText(words);
    });
  }
  const times = await rows(page)
    .locator('time')
    .evaluateAll((els) => els.map((el) => el.getAttribute('datetime') ?? ''));
  expect(times).toEqual([...times].sort().reverse());
});

test('AC2: every entry names who, what and when and opens its subject', async ({ page, as }) => {
  const task = 'Check the welcome guide';
  const id = await finish(page, as, task);
  const subjects = [
    [task, 'Anton Example finished', `/alpha/task/${id}`],
    [event, 'Asta Example published', '/alpha/publications/alpha-welcome'],
    [session, 'Alma Example shared', '/alpha/publications/alpha-outline'],
    [joined, 'joined the chapter', '/alpha/people/member-demo-alpha.member3'],
  ] as const;
  for (const [name, who, path] of subjects) {
    await home(page);
    const row = rows(page)
      .filter({ has: page.getByRole('link', { name, exact: true }) })
      .first();
    await test.step(`Who, what and when: ${name}`, async () => {
      await expect(await findRow(page, row)).toContainText(who);
      await expect(row.locator('time')).toHaveText(/\d{2}:\d{2}/);
    });
    await test.step(`Open ${name}`, async () => {
      await row.getByRole('link').click();
      await expect(page).toHaveURL(path);
      await expect(
        await see(page.getByRole('heading', { name, exact: true }).first()),
      ).toBeVisible();
    });
  }
});

test('AC3: scrolling loads older entries and keeps the ones already shown', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await home(page);
  const first = rows(page).first();
  await test.step('The newest entries arrive first', async () => {
    await expect(await see(first)).toBeVisible();
    await expect(rows(page).filter({ hasText: older })).toHaveCount(0);
  });
  const initial = await rows(page).locator('a').allTextContents();
  await test.step('Scroll to the older workshop', async () => {
    await page.getByRole('button', { name: 'Older entries' }).scrollIntoViewIfNeeded();
    await expect(await findRow(page, rows(page).filter({ hasText: older }))).toBeVisible();
    expect((await rows(page).locator('a').allTextContents()).slice(0, initial.length)).toEqual(
      initial,
    );
  });
});

test('AC4: members see only their own chapter’s activity', async ({ page, as }) => {
  for (const [chapter, own, other] of [
    ['alpha', event, 'Spring open house'],
    ['beta', 'Spring open house', event],
  ] as const) {
    await as(`${chapter}.member1`);
    await home(page, chapter);
    await test.step(`${chapter === 'alpha' ? 'Alpha' : 'Beta'} sees its own published event`, async () => {
      await expect(await findRow(page, rows(page).filter({ hasText: own }))).toBeVisible();
      await expect(rows(page).filter({ hasText: other })).toHaveCount(0);
      expect(
        (await page.request.get(`/api/c/${chapter === 'alpha' ? 'beta' : 'alpha'}/feed`)).status(),
      ).toBe(404);
    });
  }
});
