import { meSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { returnToMemberTab } from './support/member-tab';
import { wrapWorkshop } from './support/wrap-workshop';

test('Home verifies its member before restoring the crew award and its feed row @phone', async ({
  page,
}) => {
  const chapter = await wrapWorkshop(page, 'ended');
  const { member } = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json());
  await chapter.send('PUT', chapter.url, {
    kind: 'wrap',
    expectedMember: member.id,
    attended: 8,
    worked: 'The room was ready.',
    change: 'Allow more time.',
  });
  await chapter.signInAs('carl');
  await page.goto('/' + chapter.slug + '/home');
  const award = page.getByRole('listitem').filter({ hasText: '15 XP for crewing' });
  const news = page
    .getByRole('list', { name: 'Feed' })
    .getByRole('link', { name: 'Chapter workshop' });
  const visible = async () => {
    await expect(award).toContainText('Chapter workshop');
    await expect(news).toBeVisible();
  };
  const covered = async () => {
    await expect(award).toHaveCount(0);
    await expect(news).toHaveCount(0);
  };
  await visible();
  await returnToMemberTab(page, { url: chapter.at + '/feed', covered, afterRelease: visible });
  await returnToMemberTab(page, {
    url: chapter.at + '/feed',
    covered,
    switchAccount: () => chapter.signInAs('greta'),
    afterRelease: async () => {
      await expect(page.getByRole('link', { name: 'Reload page' }).first()).toBeVisible();
      await covered();
    },
  });
});
