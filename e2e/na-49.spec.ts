import { expect, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, test } from './support/evidence';
import { gammaWith, names, type Who } from './support/gamma';

const title = 'Crew workshop';
async function workshop(page: Page) {
  const chapter = await gammaWith(page, { nora: 'member', carl: 'member' });
  await chapter.signInAs('nora');
  const sample = await page.request.post(`/api/demo/c/${chapter.slug}/crew-workshop`, {
    headers: { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` },
  });
  expect(sample.status()).toBe(201);
  const event = `/${chapter.slug}/events/crew-workshop`;
  async function visit(who: Who) {
    await chapter.signInAs(who);
    await page.goto(event);
    await expect(page.getByRole('heading', { name: title })).toBeVisible();
    await page.getByRole('link', { name: 'Event crew' }).press('Enter');
    await expect(page.getByRole('heading', { name: 'Event crew' })).toBeFocused();
  }
  return { ...chapter, visit, event };
}

test('AC1: an owner adds a crew role and a member takes it @phone', async ({ page }) => {
  const { visit } = await workshop(page);
  await visit('nora');
  const row = page.getByRole('listitem').filter({ hasText: 'Welcome desk' });
  await test.step('Nora opens the welcome desk role', async () => {
    await page.getByLabel('Role name').fill('Welcome desk');
    await page.getByRole('button', { name: 'Add role' }).press('Enter');
    await expect(closeUp(row.getByText('Welcome desk'))).toBeVisible();
  });
  await visit('carl');
  await test.step('Carl takes the welcome desk', async () => {
    await expect(page.getByLabel('Role name')).toHaveCount(0);
    await row.getByRole('button', { name: 'Take role' }).press('Enter');
    await expect(closeUp(row.getByText(names.carl))).toBeFocused();
  });
  await visit('nora');
  await test.step('The owner sees who is on the desk', async () => {
    await expect(closeUp(row.getByText(names.carl))).toBeVisible();
  });
});

test('AC2: checklist tasks appear on the board linked to the event @phone', async ({ page }) => {
  const { visit, event } = await workshop(page);
  await visit('nora');
  const task = 'Prepare the room';
  await test.step('Use the event setup checklist', async () => {
    await page.getByRole('button', { name: 'Create checklist tasks' }).press('Enter');
    await expect(closeUp(page.getByRole('link', { name: task }))).toBeVisible();
    await expect(page.getByRole('link', { name: 'Welcome attendees' })).toBeVisible();
  });
  await test.step('Read the event link on the board', async () => {
    await page.getByRole('link', { name: 'Open event tasks on the board' }).press('Enter');
    const card = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: task }) });
    const back = card.getByRole('link', { name: title });
    await expect(closeUp(back)).toHaveAttribute('href', event);
    await card.getByRole('link', { name: task }).press('Enter');
    await expect(page.getByRole('heading', { name: task })).toBeVisible();
  });
  await test.step('Follow the task back to its event', async () => {
    await page.getByRole('link', { name: title }).press('Enter');
    await expect(closeUp(page.getByRole('heading', { name: title }))).toBeFocused();
  });
});

test('AC3: planned and spent totals compared with the approved estimate @phone', async ({
  page,
}) => {
  const { visit } = await workshop(page);
  await visit('nora');
  for (const [label, planned, spent] of [
    ['Room hire', '125.20', '100.05'],
    ['Name badges', '25.10', '20.15'],
  ] as const) {
    await test.step(`Record ${label.toLowerCase()}`, async () => {
      await page.getByLabel('Budget item').fill(label);
      await page.getByLabel('Planned (DKK)').fill(planned);
      await page.getByLabel('Spent (DKK)').fill(spent);
      await page.getByRole('button', { name: 'Add budget line' }).press('Enter');
      const line = page
        .getByRole('listitem')
        .filter({ has: page.getByText(label, { exact: true }) });
      await expect(closeUp(line.getByText(label))).toBeVisible();
      await expect(line).toContainText(planned);
      await expect(line).toContainText(spent);
    });
  }
  await test.step('Compare spending with the approved estimate', async () => {
    await page.reload();
    await expect(closeUp(page.getByText('DKK 120.20 spent', { exact: true }))).toBeVisible();
    await expect(page.getByText('DKK 150.30 planned', { exact: true })).toBeVisible();
    await expect(closeUp(page.getByText('DKK 200.00 approved', { exact: true }))).toBeVisible();
    await expect(closeUp(page.getByText('DKK 79.80 left', { exact: true }))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});
