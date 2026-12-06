import { meSchema, playbooksSchema, tasksSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { gammaWith } from './support/gamma';
import { test } from './support/evidence';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { wrapWorkshop } from './support/wrap-workshop';

test.beforeEach(async ({ page }, info) => {
  if (info.project.name === 'verify') await page.setViewportSize({ width: 1440, height: 900 });
});

test('Board restores rows only after a new member-bound task read @phone', async ({ page }) => {
  const chapter = await gammaWith(page, { nora: 'member' });
  const draft = await chapter.task({ title: 'Lead workshop outline', state: 'draft' });
  const address = '/' + chapter.slug + '/board';
  await page.routeWebSocket('**/live*', () => undefined);
  await page.goto(address);
  const privateRow = page.getByRole('link', { name: draft.title });
  await expect(privateRow).toBeVisible();
  await chapter.signInAs('nora');
  const { member } = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json());
  const first = page.waitForResponse(chapter.at + '/tasks');
  await page.goto(address);
  const rows = page
    .getByRole('main')
    .getByRole('link', { name: 'Write a welcome post for new members' });
  await expect(rows).toBeVisible();
  const authorized = await first;
  expect(authorized.request().headers()['x-expected-member']).toBe(member.id);
  expect(tasksSchema.parse(await authorized.json()).tasks.map((row) => row.id)).not.toContain(
    draft.id,
  );
  const tasks = await holdMemberResponse(page, chapter.at + '/tasks', 'GET');
  try {
    await page.route(
      chapter.at + '/notifications/count',
      (route) => route.fulfill({ status: 412 }),
      { times: 1 },
    );
    await page.evaluate(() => window.dispatchEvent(new Event('notification-read')));
    await tasks.held;
    await expect(rows).toHaveCount(0);
    await expect(privateRow).toHaveCount(0);
    tasks.release();
    await expect(rows).toBeVisible();
    await expect(privateRow).toHaveCount(0);
  } finally {
    await tasks.remove();
  }

  // This existing member's tab must never render the lead's unpublished work when the
  // browser session changes. Inspect the actual resource receipt in that same visit.
  const covered = async () => {
    await expect(rows).toHaveCount(0);
    await expect(privateRow).toHaveCount(0);
  };
  const refused = page.waitForResponse(
    (reply) => new URL(reply.url()).pathname === chapter.at + '/tasks' && reply.status() === 412,
  );
  await returnToMemberTab(page, {
    url: chapter.at + '/tasks',
    switchAccount: () => chapter.signInAs('greta'),
    covered,
    afterRelease: async () => {
      expect((await refused).request().headers()['x-expected-member']).toBe(member.id);
      await expect(page.getByRole('main').getByRole('link', { name: 'Reload page' })).toBeVisible();
      await covered();
    },
  });
  await returnToMemberTab(page, {
    url: chapter.at + '/tasks',
    switchAccount: () => chapter.signInAs('nora'),
    covered,
    afterRelease: async () => {
      await expect(rows).toBeVisible();
      await expect(privateRow).toHaveCount(0);
    },
  });
});

test('an interrupted Board download keeps chapter navigation and can be reopened @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  const module = await holdMemberResponse(page, '**/tasks/board-screen.tsx*', 'GET', {
    refuseBeforeCommit: 503,
  });
  await page.goto('/alpha/board', { waitUntil: 'domcontentloaded' });
  try {
    await module.held;
    const main = page.getByRole('main');
    await expect(main.getByRole('status')).toBeVisible();
    expect((await main.boundingBox())?.height).toBeGreaterThan(400);
    module.release();
    const retry = main.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeVisible();
    await expect(page.getByRole('button', { name: 'More' })).toBeVisible();
    await module.remove();
    await retry.focus();
    await retry.press('Enter');
    await expect(
      main.getByRole('link', { name: 'Write a welcome post for new members' }),
    ).toBeVisible();
  } finally {
    await module.remove();
  }
});

for (const [screen, route, endpoint] of [
  ['proposal form', 'events/proposals/new', 'proposals'],
  ['proposals', 'events/proposals', 'proposals'],
  ['events', 'events', 'events'],
  ['checklist', 'home', 'onboarding'],
] as const) {
  test(`the ${screen} collection can report membership loss before the bell @phone`, async ({
    page,
    as,
  }) => {
    await as('alpha.member1');
    await page.routeWebSocket('**/live*', () => undefined);
    await page.route('/api/c/alpha/' + endpoint, (route) => route.fulfill({ status: 404 }));
    // The first /me opens the chapter. Subsequent identity checks see the test refusal.
    await page.route('/api/c/alpha/me', (route) =>
      route.request().headers()['x-expected-member']
        ? route.fulfill({ status: 404 })
        : route.continue(),
    );
    await page.goto('/alpha/' + route);
    await expect(
      page.getByRole('main').getByRole('link', { name: 'View chapter access' }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'More' })).toHaveCount(0);
  });
}

test('public event recovery has a heading and no registration rows while the owner read waits @phone', async ({
  page,
}) => {
  const chapter = await wrapWorkshop(page, 'day');
  await page.routeWebSocket('**/live*', () => undefined);
  await page.goto(chapter.event);
  const roster = page.getByRole('list', { name: 'Who signed up' });
  await expect(roster).toBeVisible();
  const event = await holdMemberResponse(page, chapter.url.replace(/\/crew$/, ''), 'GET');
  const me = await holdMemberResponse(page, chapter.at + '/me', 'GET');
  try {
    await page.route(
      chapter.at + '/notifications/count',
      (route) => route.fulfill({ status: 412 }),
      { times: 1 },
    );
    await page.evaluate(() => window.dispatchEvent(new Event('notification-read')));
    await Promise.all([me.held, event.held]);
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { name: 'Events', level: 1 })).toBeVisible();
    await expect(main.getByRole('link', { name: 'All events' })).toBeVisible();
    await expect(main.getByRole('button', { name: 'Checking your signup…' })).toBeVisible();
    await expect(main.locator('li')).toHaveCount(0);
    await expect(main.getByText('Who signed up', { exact: true })).toHaveCount(0);
  } finally {
    await Promise.all([event.remove(), me.remove()]);
  }
});

test('a verified guide restores the author’s suggestion while recipient rows reload @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page, { nora: 'member' });
  const [guide] = playbooksSchema.parse(
    await (await chapter.send('GET', chapter.at + '/playbooks')).json(),
  );
  if (!guide) throw new Error('Missing example guide');
  const suggestions = chapter.at + '/playbooks/' + guide.id + '/suggestions';
  await chapter.signInAs('nora');
  await chapter.send(
    'PUT',
    suggestions,
    { id: crypto.randomUUID(), body: 'Reserve two tables.' },
    204,
  );
  await chapter.signInAs('greta');
  await page.goto('/' + chapter.slug + '/notifications');
  await page.getByRole('list', { name: 'Unread' }).getByRole('link').first().press('Enter');
  await page.getByRole('button', { name: 'Suggest a change' }).click();
  const field = page.getByRole('textbox', { name: 'Your suggestion' });
  await field.fill('Leave space near the door.');
  await field.evaluate((node: HTMLTextAreaElement) => {
    node.setSelectionRange(6, 11, 'backward');
  });
  const rows = await holdMemberResponse(page, suggestions, 'GET');
  try {
    await returnToMemberTab(page, {
      url: chapter.at + '/notifications/preferences',
      covered: () => expect(field).toHaveCount(0),
      afterRelease: async () => {
        await rows.held;
        await expect(page.getByText('Reserve two tables.', { exact: true })).toHaveCount(0);
        rows.release();
        await expect(field).toBeFocused();
        await expect(field).toHaveValue('Leave space near the door.');
        expect(
          await field.evaluate((node: HTMLTextAreaElement) => [
            node.selectionStart,
            node.selectionEnd,
            node.selectionDirection,
          ]),
        ).toEqual([6, 11, 'backward']);
      },
    });
  } finally {
    await rows.remove();
  }
});

test('a new signup refusal after calendar recovery names the current action @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto('/alpha/events/alpha-welcome');
  const calendar = page.getByRole('button', { name: 'Add to calendar' });
  const signup = page.getByRole('button', { name: 'Sign up', exact: true });
  await expect(signup).toBeVisible();
  const original = await page.context().cookies();
  await page.context().clearCookies();
  await calendar.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Sign in to download');
  await returnToMemberTab(page, {
    url: '/api/c/alpha/events/alpha-welcome',
    switchAccount: () => page.context().addCookies(original),
    covered: () => expect(signup).toHaveCount(0),
    afterRelease: () => expect(signup).toBeVisible(),
  });
  await page.context().clearCookies();
  await signup.press('Enter');
  await expect(page.getByRole('alert')).toContainText('Sign in again');
  await expect(calendar).toHaveCount(0);
});
