import { expect } from '@playwright/test';
import { workshop, title } from './support/crew-workshop';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, test } from './support/evidence';
import { gammaWith, names } from './support/gamma';
import { button, open, submit } from './support/planning';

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
  await page.getByRole('link', { name: 'Open event tasks on the board' }).press('Enter');
  for (const label of [task, 'Welcome attendees']) {
    await test.step(`Read the event link for ${label.toLowerCase()}`, async () => {
      const card = page
        .getByRole('listitem')
        .filter({ has: page.getByRole('link', { name: label, exact: true }) });
      const entry = card.getByRole('link', { name: label, exact: true });
      const back = card.getByRole('link', { name: title });
      await back.scrollIntoViewIfNeeded();
      await expect(closeUp(entry)).toBeVisible();
      await expect(closeUp(back)).toBeVisible();
      await expect(back).toHaveAttribute('href', event);
    });
  }
  await test.step('Open the room setup task', async () => {
    await page.getByRole('link', { name: task }).press('Enter');
    await expect(page.getByRole('heading', { name: task })).toBeVisible();
    await expect(closeUp(page.getByRole('link', { name: title }))).toHaveAttribute('href', event);
  });
  await test.step('Follow the task back to its event', async () => {
    await page.getByRole('link', { name: title }).press('Enter');
    await expect(closeUp(page.getByRole('heading', { name: title }))).toBeFocused();
  });
});

test('AC3: planned and spent totals compared with the approved estimate @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const eventTitle = 'Volunteer welcome';
  await gamma.send('PATCH', gamma.at + '/settings', { budgetLimitMinor: 20037 });
  await submit(gamma, eventTitle, 20037);
  await test.step('Approve the volunteer’s estimate', async () => {
    await open(page, gamma, eventTitle);
    await button(page, 'Approve proposal').press('Enter');
    await expect(closeUp(page.getByText('Approval recorded.', { exact: true }))).toBeVisible();
  });
  await gamma.signInAs('carl');
  await open(page, gamma, eventTitle, 'Event drafts');
  await page.getByLabel('Location', { exact: true }).fill('Main hall');
  await page.getByLabel('Capacity').fill('15');
  await button(page, 'Publish event').press('Enter');
  await page.getByRole('link', { name: 'View published event' }).press('Enter');
  await page.getByRole('link', { name: 'Event crew' }).press('Enter');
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
      await expect(closeUp(line.getByText(label, { exact: true }))).toBeVisible();
      await expect(
        closeUp(line.getByText(`DKK ${planned} planned · DKK ${spent} spent`, { exact: true })),
      ).toBeVisible();
    });
  }
  await test.step('Compare spending with the approved estimate', async () => {
    await page.reload();
    await page.getByText('DKK 80.17 left', { exact: true }).scrollIntoViewIfNeeded();
    await expect(closeUp(page.getByText('DKK 120.20 spent', { exact: true }))).toBeVisible();
    await expect(page.getByText('DKK 150.30 planned', { exact: true })).toBeVisible();
    await expect(closeUp(page.getByText('DKK 200.37 approved', { exact: true }))).toBeVisible();
    await expect(closeUp(page.getByText('DKK 80.17 left', { exact: true }))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});
