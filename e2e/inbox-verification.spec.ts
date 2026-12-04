import { meSchema } from '@nucleate/shared';
import { expect, type APIRequestContext, type Page, type WebSocketRoute } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith, ownPage } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

async function inbox(page: Page) {
  const chapter = await gammaWith(page, { nora: 'member' });
  const lead = await page.context().storageState();
  await chapter.signInAs('nora');
  const { member } = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json());
  await chapter.signInAs('greta');
  for (const title of ['Prepare the welcome table', 'Set up the seats']) {
    const task = await chapter.task({
      title,
      state: 'open',
      why: 'Welcome the team.',
      done: 'Ready for visitors.',
    });
    await chapter.send(
      'POST',
      chapter.at + '/tasks/' + task.id + '/comments',
      { body: 'Thanks @[' + member.id + ']' },
      201,
    );
  }
  await chapter.signInAs('nora');
  const url = '/' + chapter.slug + '/notifications';
  await page.goto(url);
  const list = page.getByRole('list', { name: 'Unread' });
  await expect(list.getByRole('link')).toHaveCount(2);
  return { chapter, url, list, member, lead };
}

const denials = { 'signed out': 401, removed: 404, replaced: 412 } as const;
type Denial = keyof typeof denials;
const recoveryLabel = {
  'signed out': 'Sign in again',
  removed: 'View chapter access',
  replaced: 'Reload page',
};
type Inbox = Awaited<ReturnType<typeof inbox>>;

async function endAccess(page: Page, actor: APIRequestContext, visit: Inbox, denial: Denial) {
  if (denial === 'signed out')
    expect((await page.request.delete('/api/session', { headers: ownPage() })).status()).toBe(204);
  if (denial === 'removed')
    expect(
      (
        await actor.patch(visit.chapter.at + '/people/' + visit.member.id, {
          headers: ownPage(),
          data: { status: 'removed' },
        })
      ).status(),
    ).toBe(200);
}

// A comment from the lead triggers the actual live notice and count reads.
async function mention(actor: APIRequestContext, visit: Inbox, taskId: string) {
  expect(
    (
      await actor.post(visit.chapter.at + '/tasks/' + taskId + '/comments', {
        headers: ownPage(),
        data: { body: 'Another mention @[' + visit.member.id + ']' },
      })
    ).status(),
  ).toBe(201);
}

test('a notice read in another tab gives the keyboard to the remaining notice or the empty inbox @phone', async ({
  page,
}) => {
  const { chapter, url, list } = await inbox(page);
  for (const title of ['Prepare the welcome table', 'Set up the seats']) {
    const notice = list.getByRole('link').filter({ hasText: title });
    await notice.focus();
    await returnToMemberTab(page, {
      url: chapter.at + '/notifications?unread=1',
      covered: () => expect(notice).toHaveCount(0),
      switchAccount: async (other) => {
        await other.goto(url);
        await other
          .getByRole('list', { name: 'Unread' })
          .getByRole('link')
          .filter({ hasText: title })
          .press('Enter');
        await expect(other.getByRole('heading', { name: title })).toBeVisible();
      },
    });
    const successor =
      title === 'Prepare the welcome table'
        ? list.getByRole('link')
        : page.getByText('You’re all caught up.');
    await expect(successor).toBeFocused();
    await expect(successor).toBeInViewport({ ratio: 1 });
  }
});

for (const denial of ['signed out', 'removed', 'replaced'] as const) {
  test(
    'a pending preference answer immediately covers the inbox after the recipient is ' +
      denial +
      ' @phone',
    async ({ page, browser }) => {
      const visit = await inbox(page);
      const { chapter, list, lead } = visit;
      const deniedStatus = denials[denial];
      const preferences = chapter.at + '/notifications/preferences';
      const count = chapter.at + '/notifications/count';
      const bell = page.getByRole('banner').getByRole('link', { name: /Notifications/ });
      const preference = page.getByRole('checkbox', { name: 'Mentions' });
      await expect(preference).toBeChecked();
      await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
      const earlierCount = await holdMemberResponse(page, count, 'GET');
      const put = await holdMemberResponse(page, preferences, 'PUT', { beforeCommit: true });
      const reads = await holdMemberResponse(page, preferences, 'GET', { beforeCommit: true });
      const unread = await holdMemberResponse(page, chapter.at + '/notifications?unread=1', 'GET', {
        beforeCommit: true,
      });
      const actor = await browser.newContext({ storageState: lead });
      let currentCount: Awaited<ReturnType<typeof holdMemberResponse>> | undefined;
      try {
        // A real mention starts a successful count read while the recipient still has access.
        const [task] = (await chapter.kept()).tasks;
        if (!task) throw new Error('Missing chapter task');
        await mention(actor.request, visit, task.id);
        expect(await earlierCount.held).toBe(200);
        earlierCount.letNewThrough();
        currentCount = await holdMemberResponse(page, count, 'GET', { beforeCommit: true });
        // For a replacement session the new account must already be current when the PUT is sent.
        if (denial === 'replaced') await chapter.signInAs('greta');
        // This newer count is already in flight when the PUT reports the changed access.
        await mention(actor.request, visit, task.id);
        await currentCount.held;
        await preference.press('Space');
        await put.held;
        await bell.focus();
        await endAccess(page, actor.request, visit, denial);
        const reply = page.waitForResponse(
          (response) =>
            response.url().endsWith('/notifications/preferences') &&
            response.request().method() === 'PUT',
        );
        put.release();
        expect((await reply).status()).toBe(deniedStatus);
        await expect(preference).toHaveCount(0);
        await expect(list).toHaveCount(0);
        await expect(bell).toHaveAccessibleName('Notifications');
        await expect(bell).toBeFocused();
        await currentCount.held;
        const late = page.waitForResponse(
          (response) => response.url().endsWith('/notifications/count') && response.ok(),
        );
        earlierCount.release();
        await (await late).finished();
        // Inspect the painted state after the old success, before the new read is allowed through.
        await page.evaluate(() => new Promise(requestAnimationFrame));
        await expect(bell).toHaveAccessibleName('Notifications');
        const deniedCount = page.waitForResponse(
          (response) => response.url().endsWith('/notifications/count') && !response.ok(),
        );
        currentCount.release();
        expect((await deniedCount).status()).toBe(deniedStatus);
        unread.release();
        reads.release();
        await expect(page.getByRole('link', { name: recoveryLabel[denial] })).toBeVisible();
        await expect(preference).toHaveCount(0);
        await expect(bell).toHaveAccessibleName('Notifications');
        await expect(bell).toBeFocused();
      } finally {
        put.release();
        unread.release();
        reads.release();
        earlierCount.release();
        currentCount?.release();
        await Promise.all([
          put.remove(),
          unread.remove(),
          reads.remove(),
          earlierCount.remove(),
          currentCount?.remove(),
          actor.close(),
        ]);
      }
    },
  );
}

for (const source of ['save', 'read'] as const) {
  for (const denial of ['signed out', 'removed', 'replaced'] as const) {
    test(`the first recipient ${source} refusal offers usable recovery when ${denial} @phone`, async ({
      page,
      browser,
    }) => {
      const visit = await inbox(page);
      const { chapter, lead } = visit;
      // The same recipient can lose a reminder from their Home card or from the inbox.
      const home = source === 'read' && denial === 'removed';
      if (home) await page.goto('/' + chapter.slug + '/home');
      const notice = page
        .getByRole('list', { name: home ? 'Notifications' : 'Unread' })
        .getByRole('link')
        .first();
      const preference = page.getByRole('checkbox', { name: 'Mentions' });
      const bell = page.getByRole('banner').getByRole('link', { name: /Notifications/ });
      await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
      await expect(notice).toBeVisible();
      const first = source === 'save' ? '/notifications/preferences' : '/notifications/count';
      const method = source === 'save' ? 'PUT' : 'GET';
      const bound = await holdMemberResponse(page, chapter.at + first, method, {
        beforeCommit: true,
      });
      const otherRead = await holdMemberResponse(
        page,
        chapter.at + '/notifications' + (home ? '' : '?unread=1'),
        'GET',
        { beforeCommit: true },
      );
      const actor = await browser.newContext({ storageState: lead });
      try {
        const [task] = (await chapter.kept()).tasks;
        if (!task) throw new Error('Missing chapter task');
        if (denial === 'replaced') await chapter.signInAs('greta');
        if (source === 'save') await preference.press('Space');
        else {
          await mention(actor.request, visit, task.id);
          await otherRead.held;
          await notice.focus();
        }
        await bound.held;
        const chosen =
          source === 'read' && denial === 'replaced'
            ? page.getByRole('link', { name: 'Home', exact: true })
            : undefined;
        if (chosen) await chosen.focus();
        await endAccess(page, actor.request, visit, denial);
        const attempts: string[] = [];
        page.on('request', (request) => {
          if (
            request.method() === 'GET' &&
            new URL(request.url()).pathname.startsWith(chapter.at + '/notifications')
          )
            attempts.push(request.url());
        });
        const answer = page.waitForResponse(
          (r) =>
            new URL(r.url()).pathname === chapter.at + first && r.request().method() === method,
        );
        bound.release();
        expect((await answer).status()).toBe(denials[denial]);
        const recovery = page.getByRole('link', { name: recoveryLabel[denial], exact: true });
        await expect(chosen ?? recovery).toBeFocused();
        await expect(recovery).toBeInViewport({ ratio: 1 });
        await expect(bell).toHaveAccessibleName('Notifications');
        await expect(notice).toHaveCount(0);
        await expect(preference).toHaveCount(0);
        otherRead.release();
        if (source === 'read') await otherRead.delivered;
        await page.evaluate(() => new Promise(requestAnimationFrame));
        await expect(chosen ?? recovery).toBeFocused();
        expect(attempts).toEqual([]);
        await recovery.press('Enter');
        if (denial === 'replaced') {
          await expect(page).toHaveURL(visit.url);
          await expect(bell).toHaveAccessibleName('Notifications, 0 unread');
          await expect(page.getByText('You’re all caught up.')).toBeVisible();
        } else {
          await expect(page).toHaveURL('/');
          await expect(
            page.getByRole('heading', {
              name:
                denial === 'signed out' ? 'Sign in to your chapter' : 'You are not in a chapter',
            }),
          ).toBeVisible();
        }
      } finally {
        bound.release();
        otherRead.release();
        await Promise.all([bound.remove(), otherRead.remove(), actor.close()]);
      }
    });
  }
}

test('a first preference GET refusal covers a late successful inbox on initial entry @phone', async ({
  page,
  browser,
}) => {
  const visit = await inbox(page);
  const held = await holdMemberResponse(
    page,
    visit.chapter.at + '/notifications/preferences',
    'GET',
    { beforeCommit: true },
  );
  const earlier = await holdMemberResponse(
    page,
    visit.chapter.at + '/notifications?unread=1',
    'GET',
  );
  const actor = await browser.newContext({ storageState: visit.lead });
  try {
    await page.reload();
    await held.held;
    expect(await earlier.held).toBe(200);
    const bell = page.getByRole('banner').getByRole('link', { name: /Notifications/ });
    await expect(bell).toHaveAccessibleName('Notifications, 2 unread');
    await bell.focus();
    await endAccess(page, actor.request, visit, 'removed');
    held.release();
    const recovery = page.getByRole('link', { name: 'View chapter access' });
    await expect(recovery).toBeVisible();
    await expect(bell).toHaveAccessibleName('Notifications');
    await expect(bell).toBeFocused();
    earlier.release();
    await earlier.delivered;
    await page.evaluate(() => new Promise(requestAnimationFrame));
    await expect(visit.list).toHaveCount(0);
    await expect(recovery).toBeVisible();
  } finally {
    held.release();
    earlier.release();
    await Promise.all([held.remove(), earlier.remove(), actor.close()]);
  }
});

test('a temporary inbox read failure can retry with the same verified recipient @phone', async ({
  page,
}) => {
  const { chapter, list } = await inbox(page);
  const url = chapter.at + '/notifications?unread=1';
  // A successful subscription also refreshes the inbox. Keep its handshake pending until the
  // member has used Try again, so this exercises the explicit recovery independently.
  const subscriptions: WebSocketRoute[] = [];
  await page.routeWebSocket('**/live?notifications=1', (socket) => {
    subscriptions.push(socket);
  });
  await page.route(url, (route) => route.fulfill({ status: 503 }));
  await page.reload();
  const retry = page.getByRole('button', { name: 'Try again' });
  await expect(retry).toBeVisible();
  await expect(page.getByRole('banner').getByRole('link')).toHaveAccessibleName(
    'Notifications, 2 unread',
  );
  await page.unroute(url);
  await retry.press('Enter');
  await expect(list.getByRole('link')).toHaveCount(2);
  await expect(page.getByRole('checkbox', { name: 'Mentions' })).toBeChecked();
  expect(subscriptions.length).toBeGreaterThan(0);
  for (const socket of subscriptions) socket.connectToServer();
});
