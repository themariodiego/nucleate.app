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

for (const denial of ['signed out', 'removed'] as const) {
  test(
    'a pending preference answer immediately covers the inbox after the recipient is ' +
      denial +
      ' @phone',
    async ({ page, browser }) => {
      const { chapter, list, member, lead } = await inbox(page);
      const preferences = chapter.at + '/notifications/preferences';
      const preference = page.getByRole('checkbox', { name: 'Mentions' });
      await expect(preference).toBeChecked();
      const put = await holdMemberResponse(page, preferences, 'PUT', { beforeCommit: true });
      const reads = await holdMemberResponse(page, preferences, 'GET', { beforeCommit: true });
      const unread = await holdMemberResponse(page, chapter.at + '/notifications?unread=1', 'GET', {
        beforeCommit: true,
      });
      const actor = await browser.newContext({ storageState: lead });
      try {
        await preference.press('Space');
        await put.held;
        if (denial === 'signed out') {
          expect((await page.request.delete('/api/session', { headers: ownPage() })).status()).toBe(
            204,
          );
        } else {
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
        expect((await reply).status()).toBe(denial === 'signed out' ? 401 : 404);
        await expect(preference).toHaveCount(0);
        await expect(list).toHaveCount(0);
        unread.release();
        reads.release();
        await expect(page.getByRole('button', { name: 'Try again' }).first()).toBeVisible();
        await expect(preference).toHaveCount(0);
      } finally {
        put.release();
        unread.release();
        reads.release();
        await Promise.all([put.remove(), unread.remove(), reads.remove(), actor.close()]);
      }
    },
  );
}
