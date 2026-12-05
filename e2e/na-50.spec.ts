import { expect, type Page } from '@playwright/test';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, isRecorded, test } from './support/evidence';
import { names } from './support/gamma';
import { wrapWorkshop } from './support/wrap-workshop';

const worked = 'Name badges helped people meet.';
const change = 'Open the doors earlier.';
async function writeWrap(page: Page) {
  await page.getByLabel('How many came').fill('12');
  await page.getByLabel('What worked').fill(worked);
  await page.getByLabel('What to change').fill(change);
}

test.describe(() => {
  // Record check-in on the same touch-enabled phone used by the fast phone project.
  test.use({
    viewport: async ({ viewport }, use, info) => use(isRecorded(info) ? phone.viewport : viewport),
    hasTouch: async ({ hasTouch }, use, info) => use(isRecorded(info) || hasTouch),
    isMobile: async ({ isMobile }, use, info) => use(isRecorded(info) || isMobile),
    deviceScaleFactor: async ({ deviceScaleFactor }, use, info) =>
      use(isRecorded(info) ? phone.deviceScaleFactor : deviceScaleFactor),
  });

  test('AC1: on the day a crew member ticks in a confirmed attendee @phone', async ({
    page,
    isMobile,
  }) => {
    const chapter = await wrapWorkshop(page, 'day');
    await chapter.visit('carl');
    const present = page.getByRole('checkbox', { name: names.greta });
    const name = page.getByText(names.greta, { exact: true });
    await test.step('Carl opens the check-in list', async () => {
      await name.scrollIntoViewIfNeeded();
      await expect(page.getByRole('heading', { name: 'Check-in' })).toBeVisible();
      await expect(closeUp(name)).toBeVisible();
      await expect(closeUp(present)).not.toBeChecked();
      await expect(page.getByRole('checkbox', { name: names.nora })).toHaveCount(0);
    });
    await test.step('Mark Greta present at the door', async () => {
      if (isMobile || isRecorded(test.info())) {
        expect(page.viewportSize()).toEqual(phone.viewport);
        expect(await page.evaluate(() => navigator.maxTouchPoints)).toBeGreaterThan(0);
        await name.tap();
      } else {
        await present.press('Space');
      }
      await expect(closeUp(page.getByText('1 checked in', { exact: true }))).toBeVisible();
      await expect(closeUp(name)).toBeVisible();
      await expect(closeUp(present)).toBeChecked();
    });
    await test.step('Reopen the list at the door', async () => {
      await page.reload();
      await name.scrollIntoViewIfNeeded();
      await expect(closeUp(name)).toBeVisible();
      await expect(closeUp(present)).toBeChecked();
      await expect(page.getByText('1 checked in', { exact: true })).toBeVisible();
      await expectNoAccessibilityViolations(page);
    });
  });
});

test('AC2: after the event the owner writes attendance and lessons @phone', async ({ page }) => {
  const chapter = await wrapWorkshop(page, 'ended');
  await chapter.visit('nora');
  await test.step('Count everyone who came', async () => {
    const count = page.getByLabel('How many came');
    await count.fill('12');
    await expect(closeUp(count)).toHaveValue('12');
  });
  await test.step('Record what worked', async () => {
    const field = page.getByLabel('What worked');
    await field.fill(worked);
    await expect(closeUp(field)).toHaveValue(worked);
  });
  await test.step('Keep a change for next time', async () => {
    const field = page.getByLabel('What to change');
    await field.fill(change);
    await page.reload();
    await expect(closeUp(field)).toHaveValue(change);
    await expect(page.getByLabel('How many came')).toHaveValue('12');
    await expect(page.getByLabel('What worked')).toHaveValue(worked);
    await expectNoAccessibilityViolations(page);
  });
});

test('AC3: publishing puts the wrap-up in the feed and credits the crew @phone', async ({
  page,
}) => {
  const chapter = await wrapWorkshop(page, 'ended');
  await chapter.visit('nora');
  await writeWrap(page);
  await test.step('Publish the event wrap-up', async () => {
    await page.getByRole('button', { name: 'Publish wrap-up' }).press('Enter');
    await expect(closeUp(page.getByText('12 people came', { exact: true }))).toBeVisible();
    await expect(page.getByText(worked, { exact: true })).toBeVisible();
    await expect(page.getByText(change, { exact: true })).toBeVisible();
  });
  await chapter.signInAs('carl');
  await page.goto('/' + chapter.slug + '/home');
  await test.step('Carl’s two roles earn one crew award', async () => {
    const award = page.getByRole('listitem').filter({ hasText: '15 XP for crewing' });
    await expect(award).toHaveCount(1);
    await award.scrollIntoViewIfNeeded();
    await expect(closeUp(award)).toBeVisible();
    await expect(award).toContainText('Chapter workshop');
  });
  const item = page.getByRole('listitem').filter({ hasText: 'Nora Example wrapped up' });
  const eventLink = item.getByRole('link', { name: 'Chapter workshop' });
  await test.step('See Nora’s wrap-up in the chapter feed', async () => {
    const news = item
      .locator('p')
      .filter({ has: page.getByRole('link', { name: 'Chapter workshop' }) });
    await news.scrollIntoViewIfNeeded();
    await expect(closeUp(news)).toHaveText('Nora Example wrapped up “Chapter workshop”.');
  });
  await test.step('Open the lessons from the feed', async () => {
    await eventLink.press('Enter');
    await expect(closeUp(page.getByText(worked, { exact: true }))).toBeVisible();
  });
});
