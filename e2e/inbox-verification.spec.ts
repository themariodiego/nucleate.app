import { meSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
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
      const { chapter, list, member, lead } = await inbox(page);
      const deniedStatus = { 'signed out': 401, removed: 404, replaced: 412 }[denial];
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
        expect(
          (
            await actor.request.post(chapter.at + '/tasks/' + task.id + '/comments', {
              headers: ownPage(),
              data: { body: 'Another mention @[' + member.id + ']' },
            })
          ).status(),
        ).toBe(201);
        expect(await earlierCount.held).toBe(200);
        earlierCount.letNewThrough();
        currentCount = await holdMemberResponse(page, count, 'GET', { beforeCommit: true });
        // For a replacement session the new account must already be current when the PUT is sent.
        if (denial === 'replaced') await chapter.signInAs('greta');
        await preference.press('Space');
        await put.held;
        await bell.focus();
        if (denial === 'signed out') {
          expect((await page.request.delete('/api/session', { headers: ownPage() })).status()).toBe(
            204,
          );
        } else if (denial === 'removed') {
          expect(
            (
              await actor.request.patch(chapter.at + '/people/' + member.id, {
                headers: ownPage(),
                data: { status: 'removed' },
              })
            ).status(),
          ).toBe(200);
        }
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
        if (denial === 'replaced')
          await expect(page.getByRole('link', { name: 'Reload page' })).toBeVisible();
        else await expect(page.getByRole('button', { name: 'Try again' }).first()).toBeVisible();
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
