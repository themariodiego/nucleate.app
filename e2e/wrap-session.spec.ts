import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { names } from './support/gamma';
import { wrapWorkshop } from './support/wrap-workshop';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

test('a crew roster is covered while its member is being checked @phone', async ({ page }) => {
  const chapter = await wrapWorkshop(page, 'day');
  await chapter.visit('carl');
  const tick = page.getByRole('checkbox', { name: names.greta });
  await expect(tick).toBeVisible();
  const write = await holdMemberResponse(page, chapter.url, 'PUT', { beforeCommit: true });
  try {
    await tick.press('Space');
    await write.held;
    await expect(page.getByText('Saving check-in…')).toBeVisible();
    await returnToMemberTab(page, {
      url: chapter.url,
      switchAccount: () => chapter.signInAs('greta'),
      covered: () => expect(tick).toHaveCount(0),
      whileHeld: async () => {
        write.release();
        await write.delivered;
      },
    });
  } finally {
    write.release();
  }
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

test('an open crew Home receives the wrap and XP when the owner publishes in another browser @phone', async ({
  page,
  browser,
}, info) => {
  const chapter = await wrapWorkshop(page, 'ended');
  await chapter.signInAs('carl');
  const viewer = await browser.newContext({
    storageState: await page.context().storageState(),
    baseURL: info.project.use.baseURL ?? '',
  });
  try {
    const home = await viewer.newPage();
    await home.goto('/' + chapter.slug + '/home');
    await expect(home.getByText('You have 0 XP.')).toBeVisible();
    await chapter.visit('nora');
    await page.getByLabel('What worked').fill('The room was ready.');
    await page.getByLabel('What to change').fill('Open earlier.');
    await page.getByRole('button', { name: 'Publish wrap-up' }).press('Enter');
    await expect(home.getByText('You have 15 XP.')).toBeVisible();
    await expect(
      home.getByRole('listitem').filter({ hasText: 'Nora Example wrapped up' }),
    ).toHaveCount(1);
  } finally {
    await viewer.close();
  }
});

test('a second owner tab can publish without discarding the first tab’s private wording @phone', async ({
  page,
}) => {
  const chapter = await wrapWorkshop(page, 'ended');
  await chapter.visit('nora');
  const field = page.getByLabel('What worked');
  await field.fill('Room for more tables.');
  await returnToMemberTab(page, {
    url: chapter.url,
    covered: async () => {
      await expect(field).toHaveCount(0);
      await expect(page.getByText('Room for more tables.', { exact: true })).toHaveCount(0);
    },
    switchAccount: async (other) => {
      await other.goto(chapter.event + '/crew');
      await other.getByLabel('What worked').fill('The signs helped.');
      await other.getByLabel('What to change').fill('Bring badges.');
      await other.getByRole('button', { name: 'Publish wrap-up' }).press('Enter');
      await expect(other.getByText('The signs helped.', { exact: true })).toBeVisible();
    },
  });
  await expect(page.getByText('The signs helped.', { exact: true })).toBeVisible();
  const retained = page.getByText('Your unpublished draft', { exact: true });
  await expect(retained).toBeFocused();
  await retained.press('Enter');
  await expect(page.getByText('What worked: Room for more tables.', { exact: true })).toBeVisible();
  const discard = page.getByRole('button', { name: 'Discard this draft' });
  await discard.focus();
  await returnToMemberTab(page, {
    url: chapter.url,
    covered: async () => {
      await expect(discard).toHaveCount(0);
      await expect(page.getByText('What worked: Room for more tables.')).toHaveCount(0);
    },
  });
  await expect(discard).toBeFocused();
  await discard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Event wrap-up' })).toBeFocused();
});
