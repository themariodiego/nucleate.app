import { expect, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, test } from './support/evidence';
import { gammaWith, welcomePlaybook } from './support/gamma';
import { misfits } from './support/measure';

const progress = (page: Page) =>
  page.getByRole('list', { name: 'Member progress' }).getByRole('listitem');
const custom = 'Meet your chapter buddy';

test('AC1: a lead configures the checklist and members tick custom steps', async ({ page }) => {
  const { slug, signInAs } = await gammaWith(page, { nora: 'member' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/${slug}/home`);
  await test.step('Open the chapter checklist from Home', async () => {
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('link', { name: 'Manage onboarding' }).click();
    await expect(closeUp(page.getByRole('heading', { name: 'Chapter onboarding' }))).toBeVisible();
  });
  await test.step('Add a step for members to check off', async () => {
    await page.locator('summary').filter({ hasText: 'Edit checklist' }).click();
    await page.getByLabel('New custom step').fill(custom);
    await page.getByRole('button', { name: 'Add step', exact: true }).click();
    await expect(closeUp(page.getByText(custom, { exact: true }))).toBeVisible();
  });
  await test.step('Take Connect Claude off the checklist', async () => {
    await page.getByRole('checkbox', { name: 'Connect Claude' }).click();
    await expect(page.getByRole('checkbox', { name: 'Connect Claude' })).not.toBeChecked();
    await expect(
      closeUp(page.locator('label').filter({ hasText: 'Connect Claude' })),
    ).toBeVisible();
  });
  await signInAs('nora');
  await page.goto(`/${slug}/home`);
  await test.step('Check off your custom step and return to it', async () => {
    const list = page.getByRole('region', { name: 'Your first steps' });
    await expect(list.getByText('Connect Claude')).toHaveCount(0);
    const tick = list.getByRole('button', { name: custom });
    await tick.focus();
    const saved = page.waitForResponse(
      (response) => response.request().method() === 'PUT' && response.url().endsWith('/done'),
    );
    await tick.press('Enter');
    const row = list.getByRole('listitem').filter({ hasText: custom });
    const completed = row.getByText(custom, { exact: true });
    await expect(completed).toBeFocused();
    await expect(completed).toHaveAccessibleDescription('Complete');
    expect((await saved).status()).toBe(204);
    await page.reload();
    await expect(closeUp(row)).toContainText('Complete');
    await expect(list).toContainText('2 of 5 complete');
  });
  await test.step('The management screen is for leads', async () => {
    await page.getByRole('button', { name: 'More' }).click();
    await expect(page.getByRole('link', { name: 'Manage onboarding' })).toHaveCount(0);
    await page.goto(`/${slug}/onboarding`);
    await expect(
      closeUp(page.getByRole('heading', { name: 'This page is for leads' })),
    ).toBeVisible();
  });
});

test('AC2: a lead sees each member’s checklist progress and time since joining', async ({
  page,
}) => {
  const { slug, signInAs } = await gammaWith(page, { nora: 'member', carl: 'coordinator' });
  await signInAs('nora');
  await page.goto(`/${slug}/playbooks`);
  await page.getByRole('link', { name: welcomePlaybook }).click();
  await expect(page.getByRole('heading', { name: welcomePlaybook })).toBeVisible();
  await signInAs('greta');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/${slug}/onboarding`);
  await test.step('Read Nora’s progress and when she joined', async () => {
    const nora = progress(page).filter({ hasText: 'Nora Example' });
    await expect(closeUp(nora.locator('div').first())).toContainText('2 of 5 complete');
    await expect(nora).toContainText('Joined today');
  });
  await test.step('See the other members on a phone', async () => {
    const carl = progress(page).filter({ hasText: 'Carl Example' });
    await expect(closeUp(carl.locator('div').first())).toContainText('1 of 5 complete');
    await expect(carl).toContainText('Joined today');
    await expect(progress(page)).toHaveCount(3);
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page);
  });
});

test('AC3: members without progress for more than 14 days come first', async ({ page }) => {
  const { slug, signInAs } = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const aged = await page.request.post(`/api/demo/c/${slug}/days-pass`, {
    headers: { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` },
    data: { days: 15 },
  });
  expect(aged.status()).toBe(204);
  await signInAs('carl');
  await page.goto(`/${slug}/playbooks`);
  await page.getByRole('link', { name: welcomePlaybook }).click();
  await expect(page.getByRole('heading', { name: welcomePlaybook })).toBeVisible();
  await signInAs('greta');
  await page.goto(`/${slug}/onboarding`);
  await test.step('The members waiting longest appear first', async () => {
    const waiting = progress(page).filter({ hasText: 'No progress for over 14 days' });
    await expect(waiting).toHaveCount(2);
    await expect(progress(page).nth(0)).toContainText('No progress for over 14 days');
    await expect(progress(page).nth(1)).toContainText('No progress for over 14 days');
    await expect(
      closeUp(waiting.filter({ hasText: 'Nora Example' }).locator('div').first()),
    ).toContainText('Joined 15 days ago');
  });
  await test.step('Carl’s recent step puts him after the waiting members', async () => {
    await expect(closeUp(progress(page).last().locator('div').first())).toContainText(
      'Carl Example',
    );
    await expect(progress(page).last()).toContainText('2 of 5 complete');
    await expect(progress(page).last()).not.toContainText('No progress for over 14 days');
  });
});
