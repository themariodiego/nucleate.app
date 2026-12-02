import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { workshop } from './support/crew-workshop';

async function hold(page: Page, method: string, status?: number, beforeCommit = false) {
  let resume!: () => void;
  let started!: () => void;
  const wait = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const intercepted = new Promise<void>((resolve) => {
    started = resolve;
  });
  await page.route('**/events/crew-workshop/crew', async (route) => {
    if (route.request().method() !== method) return route.fallback();
    const response = beforeCommit ? undefined : await route.fetch();
    started();
    await wait;
    await route.fulfill(status ? { status } : { response: response ?? (await route.fetch()) });
  });
  return { intercepted, resume };
}
const back = (page: Page) =>
  page.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
  });

test('private budget and draft stay absent during a held account check and late write @phone', async ({
  page,
}, info) => {
  if (info.project.name === 'verify') await page.setViewportSize({ width: 1440, height: 900 });
  const { visit, signInAs } = await workshop(page);
  await visit('nora');
  await page.getByLabel('Budget item').fill('Private room invoice');
  await page.getByLabel('Planned (DKK)').fill('10');
  await page.getByLabel('Spent (DKK)').fill('8');
  const write = await hold(page, 'PUT');
  await page.getByRole('button', { name: 'Add budget line' }).press('Enter');
  await write.intercepted;
  await signInAs('carl');
  const read = await hold(page, 'GET');
  try {
    await back(page);
    await expect(page.getByLabel('Budget item')).toHaveCount(0);
    await read.intercepted;
    write.resume();
    await expect(page.getByText('Private room invoice', { exact: true })).toHaveCount(0);
    await expect(page.getByText('DKK 200.00 approved', { exact: true })).toHaveCount(0);
  } finally {
    write.resume();
    read.resume();
  }
  await expect(page.getByRole('link', { name: 'Reopen event' })).toBeVisible();
  await page.getByRole('link', { name: 'Reopen event' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Crew roles' })).toBeVisible();
  await expect(page.getByLabel('Budget item')).toHaveCount(0);
});

test('an ordinary focus return restores the owner’s field, selection and unsaved draft without browser storage @phone', async ({
  page,
}, info) => {
  if (info.project.name === 'verify') await page.setViewportSize({ width: 1440, height: 900 });
  const { visit } = await workshop(page);
  await visit('nora');
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw Error('Storage unavailable');
    };
  });
  const item = page.getByLabel('Budget item');
  await item.fill('Room supplies');
  await item.evaluate((node: HTMLInputElement) => {
    node.setSelectionRange(2, 6, 'backward');
  });
  const read = await hold(page, 'GET');
  try {
    await back(page);
    await expect(item).toHaveCount(0);
    await read.intercepted;
  } finally {
    read.resume();
  }
  await expect(item).toBeFocused();
  await expect(item).toHaveValue('Room supplies');
  expect(
    await item.evaluate((node: HTMLInputElement) => [
      node.selectionStart,
      node.selectionEnd,
      node.selectionDirection,
    ]),
  ).toEqual([2, 6, 'backward']);
});

test('a late role receipt keeps a newer role and the draft written in another tab @phone', async ({
  page,
}) => {
  const { visit, event } = await workshop(page);
  await visit('nora');
  await page.getByLabel('Role name').fill('Room host');
  const write = await hold(page, 'PUT');
  await page.getByRole('button', { name: 'Add role' }).press('Enter');
  await write.intercepted;
  const other = await page.context().newPage();
  try {
    await other.goto(event + '/crew');
    await other.getByLabel('Role name').fill('');
    await other.getByLabel('Role name').fill('Evening usher');
    await other.getByRole('button', { name: 'Add role' }).press('Enter');
    await expect(other.getByText('Evening usher', { exact: true })).toBeVisible();
    await other.getByLabel('Role name').fill('Later draft');
    await back(page);
    await expect(page.getByText('Evening usher', { exact: true })).toBeVisible();
    write.resume();
    await expect(page.getByRole('button', { name: 'Add role' })).toBeEnabled();
    await expect(page.getByText('Evening usher', { exact: true })).toBeVisible();
    await expect(page.getByText('Room host', { exact: true })).toHaveCount(1);
    await page.reload();
    await expect(page.getByLabel('Role name')).toHaveValue('Later draft');
  } finally {
    write.resume();
    await other.close();
  }
});

test('a late uncertain save stays recoverable after the same owner returns @phone', async ({
  page,
}) => {
  const { visit } = await workshop(page);
  await visit('nora');
  await page.getByLabel('Role name').fill('Evening host');
  const write = await hold(page, 'PUT', 503);
  await page.getByRole('button', { name: 'Add role' }).press('Enter');
  await write.intercepted;
  const read = await hold(page, 'GET');
  try {
    await back(page);
    await read.intercepted;
    write.resume();
    await expect(page.getByLabel('Role name')).toHaveCount(0);
  } finally {
    read.resume();
    write.resume();
  }
  await expect(page.getByRole('alert')).toBeFocused();
  await expect(page.getByLabel('Role name')).toHaveValue('Evening host');
  await page.unroute('**/events/crew-workshop/crew');
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(page.getByLabel('Role name')).toBeFocused();
  await expect(page.getByLabel('Role name')).toHaveValue('');
  await expect(page.getByText('Evening host', { exact: true })).toHaveCount(1);
});

test('checklist completion arriving after an older read shows the committed tasks @phone', async ({
  page,
}) => {
  const { visit } = await workshop(page);
  await visit('nora');
  const write = await hold(page, 'PUT', undefined, true);
  await page.getByRole('button', { name: 'Create checklist tasks' }).press('Enter');
  await write.intercepted;
  const read = await hold(page, 'GET');
  try {
    await back(page);
    await read.intercepted;
    write.resume();
    await expect(page.getByRole('link', { name: 'Prepare the room' })).toHaveCount(0);
  } finally {
    read.resume();
    write.resume();
  }
  await expect(page.getByRole('link', { name: 'Prepare the room' })).toBeFocused();
  await expect(page.getByRole('link', { name: 'Welcome attendees' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create checklist tasks' })).toHaveCount(0);
});
