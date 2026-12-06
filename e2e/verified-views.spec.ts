import { activitySchema, meSchema, playbooksSchema, teamsSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

test.beforeEach(async ({ page }, info) => {
  if (info.project.name === 'verify') await page.setViewportSize({ width: 1440, height: 900 });
  await page.routeWebSocket('**/live*', () => undefined);
});

async function expectRecovery(page: Page) {
  await expect(page.getByRole('button', { name: 'More' })).toHaveCount(0);
  await expect(
    page.getByRole('main').getByRole('link', { name: /Reload page|Sign in/ }),
  ).toBeVisible();
}

test('direct task return waits for current activity and keeps the author’s selection @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page);
  const task = (await chapter.kept()).tasks[0];
  if (!task) throw new Error('Missing welcome task');
  const base = chapter.at + '/tasks/' + task.id;
  await chapter.send('POST', base + '/comments', { body: 'Old table plan.' }, 201);
  const { activity } = activitySchema.parse(
    await (await chapter.send('GET', base + '/activity')).json(),
  );
  const posted = activity.find((row) => row.kind === 'comment');
  if (!posted) throw new Error('Missing table plan');
  await page.goto('/' + chapter.slug + '/task/' + task.id);
  const old = page.getByText('Old table plan.', { exact: true });
  const field = page.getByRole('textbox', { name: 'Add a comment' });
  await expect(old).toBeVisible();
  await field.fill('My next table plan.');
  await field.evaluate((node: HTMLTextAreaElement) => {
    node.setSelectionRange(3, 7, 'backward');
  });
  const rows = await holdMemberResponse(page, base + '/activity', 'GET', { beforeCommit: true });
  try {
    await returnToMemberTab(page, {
      url: chapter.at + '/tasks',
      covered: () => expect(field).toHaveCount(0),
      whileHeld: async () => {
        await chapter.send('DELETE', base + '/comments/' + posted.id, undefined, 204);
        await chapter.send('POST', base + '/comments', { body: 'Current table plan.' }, 201);
      },
      afterRelease: async () => {
        await expect(field).toHaveValue('My next table plan.');
        await expect(old).toHaveCount(0);
        await rows.held;
        rows.release();
        await expect(page.getByText('Current table plan.', { exact: true })).toBeVisible();
        await expect(field).toBeFocused();
        expect(
          await field.evaluate((node: HTMLTextAreaElement) => [
            node.selectionStart,
            node.selectionEnd,
            node.selectionDirection,
          ]),
        ).toEqual([3, 7, 'backward']);
      },
    });
  } finally {
    await rows.remove();
  }
});

test('a quiet task activity refresh reports a current session refusal @phone', async ({ page }) => {
  const chapter = await gammaWith(page);
  const task = (await chapter.kept()).tasks[0];
  if (!task) throw new Error('Missing welcome task');
  const base = chapter.at + '/tasks/' + task.id;
  await page.goto('/' + chapter.slug + '/task/' + task.id);
  const field = page.getByRole('textbox', { name: 'Add a comment' });
  await field.fill('Review the table plan.');
  await page.route(base + '/activity', (route) => route.fulfill({ status: 401 }));
  await page.route(chapter.at + '/me', (route) => route.fulfill({ status: 401 }));
  await page.getByRole('button', { name: 'Add comment' }).click();
  await expectRecovery(page);
  await expect(field).toHaveCount(0);
});

for (const action of ['suggestion', 'acknowledgement'] as const) {
  for (const outcome of ['current', 'retired', 'resource'] as const) {
    test(`guide ${action} handles a ${outcome} refusal in its issuing visit @phone`, async ({
      page,
    }) => {
      const chapter = await gammaWith(page);
      const [guide] = playbooksSchema.parse(
        await (await chapter.send('GET', chapter.at + '/playbooks')).json(),
      );
      if (!guide) throw new Error('Missing guide');
      const path = '/playbooks/' + guide.id;
      const writing = action === 'suggestion';
      const held = await holdMemberResponse(
        page,
        chapter.at + path + (writing ? '/suggestions' : '/read'),
        writing ? 'PUT' : 'POST',
        { refuseBeforeCommit: outcome === 'resource' ? 403 : 412 },
      );
      try {
        await page.goto('/' + chapter.slug + path);
        const trigger = page.getByRole('button', { name: 'Suggest a change' });
        await trigger.click();
        const field = page.getByRole('textbox', { name: 'Your suggestion' });
        await field.fill('Use the latest table plan.');
        if (writing) await page.getByRole('button', { name: 'Send suggestion' }).click();
        await held.held;
        if (outcome === 'retired') {
          held.letNewThrough();
          await returnToMemberTab(page, {
            url: chapter.at + '/playbooks',
            covered: () => expect(field).toHaveCount(0),
            afterRelease: () => expect(field).toBeVisible(),
          });
        }
        if (outcome !== 'resource')
          await page.route(chapter.at + '/me', (route) => route.fulfill({ status: 412 }));
        held.release();
        await held.delivered;
        if (outcome === 'current') {
          await expectRecovery(page);
          await expect(field).toHaveCount(0);
        } else {
          if (outcome === 'resource')
            await expect(
              page.getByText(writing ? /could not be sent/i : /visit could not be saved/i).first(),
            ).toBeVisible();
          await expect(field).toHaveValue('Use the latest table plan.');
          await expect(page.getByRole('button', { name: 'More' })).toBeVisible();
        }
      } finally {
        await held.remove();
      }
    });
  }
}

for (const person of ['greta', 'nora'] as const) {
  test(`the restored directory reads People and Teams as ${person} @phone`, async ({ page }) => {
    const chapter = await gammaWith(page, { nora: 'member', carl: 'member' });
    const people = (await (await chapter.send('GET', chapter.at + '/people')).json()) as {
      people: { id: string; name: string }[];
    };
    const carl = people.people.find((entry) => entry.name === 'Carl Example');
    if (!carl) throw new Error('Missing example member');
    await chapter.send('PATCH', chapter.at + '/people/' + carl.id, { status: 'paused' });
    await chapter.signInAs(person);
    const { member } = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json());
    await page.goto('/' + chapter.slug + '/people');
    const active = page.getByRole('link', { name: /Nora Example/ }).first();
    await expect(active).toBeVisible();
    const opened = ['people', 'teams'].map((name) => page.waitForResponse(chapter.at + '/' + name));
    await page.route(
      chapter.at + '/notifications/count',
      (route) => route.fulfill({ status: 412 }),
      { times: 1 },
    );
    await page.evaluate(() => window.dispatchEvent(new Event('notification-read')));
    for (const response of await Promise.all(opened)) {
      expect(response.request().headers()['x-expected-member']).toBe(member.id);
    }
    await expect(active).toBeVisible();
    await expect(page.getByText('Carl Example', { exact: true })).toHaveCount(
      person === 'greta' ? 1 : 0,
    );
  });
}

test('verified Board restores the task link and forward tab order @phone', async ({ page, as }) => {
  await as('alpha.member1');
  await page.goto('/alpha/board');
  const tasks = page.getByRole('main').locator('li a[href*="/task/"]');
  const first = tasks.first();
  const next = tasks.nth(1);
  await first.focus();
  await returnToMemberTab(page, {
    url: '/api/c/alpha/tasks',
    covered: () => expect(first).toHaveCount(0),
    afterRelease: async () => {
      await expect(first).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(next).toBeFocused();
    },
  });
});

for (const screen of ['teams', 'team'] as const) {
  test(`direct ${screen} download keeps navigation, announces loading and retries @phone`, async ({
    page,
  }) => {
    const chapter = await gammaWith(page);
    const [team] = teamsSchema.parse(
      await (await chapter.send('GET', chapter.at + '/teams')).json(),
    ).teams;
    if (!team) throw new Error('Missing team');
    const module = await holdMemberResponse(page, '**/teams/' + screen + '-screen.tsx*', 'GET', {
      refuseBeforeCommit: 503,
    });
    try {
      await page.goto('/' + chapter.slug + '/teams' + (screen === 'teams' ? '' : '/' + team.id), {
        waitUntil: 'domcontentloaded',
      });
      await module.held;
      const main = page.getByRole('main');
      await expect(main.getByRole('status')).toBeVisible();
      await expect(page.getByRole('button', { name: 'More' })).toBeVisible();
      module.release();
      const retry = main.getByRole('button', { name: 'Try again' });
      await expect(retry).toBeVisible();
      await module.remove();
      await retry.press('Enter');
      await expect(
        main.getByRole('heading', { name: screen === 'teams' ? 'Teams' : team.name, exact: true }),
      ).toBeVisible();
    } finally {
      await module.remove();
    }
  });
}

test('a surviving direct inline edit recovers its selection after the authorized row returns @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page);
  const task = (await chapter.kept()).tasks[0];
  if (!task) throw new Error('Missing welcome task');
  const base = chapter.at + '/tasks/' + task.id;
  await chapter.send('POST', base + '/comments', { body: 'Original table plan.' }, 201);
  await page.goto('/' + chapter.slug + '/task/' + task.id);
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Original table plan.' })
    .getByRole('button', { name: 'Edit', exact: true })
    .click();
  const field = page.getByRole('textbox', { name: 'Edit your comment' });
  await field.fill('Revised table plan.');
  await field.evaluate((node: HTMLTextAreaElement) => {
    node.setSelectionRange(8, 13, 'backward');
  });
  const rows = await holdMemberResponse(page, base + '/activity', 'GET');
  try {
    await returnToMemberTab(page, {
      url: chapter.at + '/tasks',
      covered: () => expect(field).toHaveCount(0),
      afterRelease: async () => {
        await rows.held;
        await expect(field).toHaveCount(0);
        rows.release();
        await expect(field).toHaveValue('Revised table plan.');
        await expect(field).toBeFocused();
        expect(
          await field.evaluate((node: HTMLTextAreaElement) => [
            node.selectionStart,
            node.selectionEnd,
            node.selectionDirection,
          ]),
        ).toEqual([8, 13, 'backward']);
      },
    });
  } finally {
    await rows.remove();
  }
});

test('a Board task leaving the current filter hands the keyboard to the Board heading @phone', async ({
  page,
  isMobile,
}) => {
  const chapter = await gammaWith(page);
  const task = (await chapter.kept()).tasks[0];
  if (!task) throw new Error('Missing welcome task');
  const base = chapter.at + '/tasks/' + task.id;
  await chapter.send('POST', base + '/claim');
  await page.goto('/' + chapter.slug + '/board');
  await page.getByRole('button', { name: 'Mine', exact: true }).click();
  if (isMobile) await page.getByRole('tab', { name: /^In progress / }).click();
  const link = page.getByRole('link', { name: task.title, exact: true });
  await link.focus();
  await returnToMemberTab(page, {
    url: chapter.at + '/tasks',
    switchAccount: async () => {
      await chapter.send('POST', base + '/give-back', {
        reason: 'Another member will take this task.',
      });
    },
    covered: () => expect(link).toHaveCount(0),
    afterRelease: async () => {
      await expect(page.getByRole('heading', { name: 'Board', exact: true })).toBeFocused();
      await expect(link).toHaveCount(0);
    },
  });
});
