import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { names } from './support/gamma';
import { wrapWorkshop } from './support/wrap-workshop';
import { returnToMemberTab } from './support/member-tab';

test('a crew roster is covered while its member is being checked @phone', async ({ page }) => {
  const chapter = await wrapWorkshop(page, 'day');
  await chapter.visit('carl');
  const tick = page.getByRole('checkbox', { name: names.greta });
  await expect(tick).toBeVisible();
  await returnToMemberTab(page, {
    url: chapter.url,
    switchAccount: () => chapter.signInAs('greta'),
    covered: () => expect(tick).toHaveCount(0),
  });
  await page.getByRole('link', { name: 'Reopen event' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Crew roles' })).toBeVisible();
  await expect(tick).toHaveCount(0);
});

test('an owner’s private draft returns to its field only for that owner @phone', async ({
  page,
}) => {
  const chapter = await wrapWorkshop(page, 'ended');
  await chapter.visit('nora');
  const field = page.getByLabel('What worked');
  await field.fill('Private draft for next time.');
  const covered = () => expect(field).toHaveCount(0);
  await returnToMemberTab(page, { url: chapter.url, covered });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('Private draft for next time.');
  await returnToMemberTab(page, {
    url: chapter.url,
    switchAccount: () => chapter.signInAs('carl'),
    covered,
  });
  await page.getByRole('link', { name: 'Reopen event' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Crew roles' })).toBeVisible();
  await covered();
});
