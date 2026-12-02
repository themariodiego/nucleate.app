import { expect, type Page } from '@playwright/test';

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

export async function changeInOtherTab(other: Page, name: string) {
  await other.goto('/demo');
  await other.getByRole('button', { name: new RegExp(name) }).click();
  await expect(other).toHaveURL('/alpha/home');
}

/** Keep the old response in transit while another account signs in and reads the same route. */
export async function holdProposalResponse(page: Page, method: 'GET' | 'POST') {
  let release!: () => void;
  let arrived!: (status: number) => void;
  let done!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const status = new Promise<number>((resolve) => {
    arrived = resolve;
  });
  const delivered = new Promise<void>((resolve) => {
    done = resolve;
  });
  let holding = true;
  await page.route('/api/c/alpha/proposals', async (route) => {
    if (!holding || route.request().method() !== method) return route.continue();
    const response = await route.fetch();
    arrived(response.status());
    await gate;
    await route.fulfill({ response });
    done();
  });
  return {
    status,
    delivered,
    letNewThrough: () => {
      holding = false;
    },
    release: () => {
      holding = false;
      release();
    },
  };
}
