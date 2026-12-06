import type { Page } from '@playwright/test';

export const form = '/alpha/events/proposals/new';
export const title = 'Private exchange idea';

export async function fillProposal(page: Page, fromEvents = false) {
  if (fromEvents) {
    await page.goto('/alpha/events');
    await page.getByRole('link', { name: 'Propose an event', exact: true }).press('Enter');
  } else {
    await page.goto(form);
  }
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Goal', { exact: true }).fill('Help new volunteers learn.');
  await page.getByLabel('Who is it for?').fill('New volunteers');
  await page.getByLabel('Rough date').fill('2027-03-12');
  await page.getByLabel('What does it need?').fill('A meeting room');
  await page.getByLabel('Budget estimate (DKK)').fill('125.50');
}
