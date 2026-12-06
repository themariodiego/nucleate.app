import { expect } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, test } from './support/evidence';

test('AC1: propose an event with its purpose, audience, date, needs and budget @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await page.goto('/alpha/events');
  await test.step('Open the proposal form from Events', async () => {
    await page.getByRole('link', { name: 'Propose an event', exact: true }).press('Enter');
    await expect(closeUp(page.getByRole('heading', { name: 'Propose an event' }))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Describe a skills exchange for new volunteers', async () => {
    await page.getByLabel('Title', { exact: true }).fill('Volunteer skills exchange');
    await page.getByLabel('Goal', { exact: true }).fill('Practice explaining a project.');
    await page.getByLabel('Who is it for?').fill('New volunteers');
    await page.getByLabel('Rough date').fill('2027-03-12');
    await page.getByLabel('What does it need?').fill('A room and a projector');
    await page.getByLabel('Budget estimate (DKK)').fill('125.50');
    await page.reload();
    await expect(page.getByLabel('Budget estimate (DKK)')).toHaveValue('125.50');
    await page.getByRole('button', { name: 'Submit proposal' }).click();
    await expect(
      closeUp(page.getByRole('heading', { name: 'Volunteer skills exchange' })),
    ).toBeVisible();
  });
  await page.reload();
  for (const [step, value] of [
    ['Read the goal after submitting', 'Practice explaining a project.'],
    ['See who the exchange is for', 'New volunteers'],
    ['Keep the proposed calendar day', 'Fri 12 Mar'],
    ['Check the room and equipment', 'A room and a projector'],
    ['Read the estimate in Danish kroner', 'DKK 125.50'],
  ] as const) {
    await test.step(step, async () => {
      const fact = page.getByText(value, { exact: !value.startsWith('Fri') });
      await fact.scrollIntoViewIfNeeded();
      await expect(closeUp(fact)).toBeVisible();
      if (value.startsWith('Fri')) await expect(fact).toHaveAttribute('datetime', '2027-03-12');
    });
  }
  await expect(page.getByText('Awaiting review', { exact: true })).toBeVisible();
});

test('AC2: return to my proposal to read its status and lead comments @phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto('/alpha/events');
  await test.step('Find my proposals in Events', async () => {
    await page.getByRole('link', { name: 'Your proposals', exact: true }).click();
    const link = page.getByRole('link', { name: 'Open lab afternoon' });
    await expect(closeUp(link)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Open the proposal and read its status', async () => {
    await page.getByRole('link', { name: 'Open lab afternoon' }).click();
    await page.reload();
    await expect(closeUp(page.getByText('Question from a lead', { exact: true }))).toBeVisible();
  });
  await test.step('Read the question from Asta', async () => {
    const comment = page
      .getByRole('listitem')
      .filter({ hasText: 'How many tables will you need?' });
    await comment.scrollIntoViewIfNeeded();
    await expect(closeUp(comment.getByText('Asta Example', { exact: true }))).toBeVisible();
    await expect(closeUp(comment.getByText('How many tables will you need?'))).toBeVisible();
  });
  await expectNoAccessibilityViolations(page);
});
