import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { workshop } from './support/crew-workshop';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

const button = (p: Page, name: string) => p.getByRole('button', { name, exact: true });
const item = (p: Page) => p.getByLabel('Budget item');
const plan = (p: Page) => p.getByLabel('Planned (DKK)');
const spent = (p: Page) => p.getByLabel('Spent (DKK)');
const confirmed = (p: Page) => p.getByText('Your budget line was added.', { exact: true });
async function enter(p: Page) {
  await item(p).fill('Badges');
  await plan(p).fill('25');
  await spent(p).fill('15');
}

test('a lost creation reply plus a later edit is confirmed by line ID after retry and reload @phone', async ({
  page,
}) => {
  const { at, event, visit, signInAs } = await workshop(page);
  const url = at + '/events/crew-workshop/crew';
  await visit('nora');
  const other = await page.context().newPage();
  await other.goto(event + '/crew');
  await expect(item(other)).toBeVisible();
  await enter(page);
  const held = await holdMemberResponse(page, url, 'PUT', { status: 503 });
  await button(page, 'Add budget line').press('Enter');
  expect(await held.held).toBe(200);
  try {
    await returnToMemberTab(other, { url, covered: () => expect(item(other)).toHaveCount(0) });
    await button(other, 'Edit Badges').press('Enter');
    await item(other).fill('Name tags');
    await spent(other).fill('18.50');
    await button(other, 'Save changes').press('Enter');
    await expect(button(other, 'Edit Name tags')).toBeVisible();
  } finally {
    await held.remove();
  }
  // No foreground refresh here: the first tab has only its lost acknowledgement.
  const refused = page.waitForResponse(
    (r) => r.url().endsWith(url) && r.request().method() === 'PUT' && r.status() === 409,
  );
  await button(page, 'Try again').press('Enter');
  await refused;
  await expect(confirmed(page)).toBeFocused();
  await page.reload();
  await expect(confirmed(page)).toBeVisible();
  const receipt = page.getByRole('region', { name: 'Your budget line was added.' });
  await expect(receipt.getByText('Name tags', { exact: true })).toBeVisible();
  await expect(
    receipt.getByText('DKK 25.00 planned · DKK 18.50 spent', { exact: true }),
  ).toBeVisible();
  await returnToMemberTab(page, {
    url,
    switchAccount: async () => {
      await signInAs('carl');
    },
    covered: async () => {
      await expect(confirmed(page)).toHaveCount(0);
      await expect(button(page, 'Edit Name tags')).toHaveCount(0);
    },
  });
  await expect(page.getByRole('link', { name: 'Reopen event' })).toBeVisible();
  await visit('nora');
  await confirmed(page).focus();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Continue')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(item(page)).toBeFocused();
  await expect(item(page)).toHaveValue('');
  await expect(
    page.getByText('DKK 25.00 planned · DKK 18.50 spent', { exact: true }),
  ).toBeVisible();
  await expect(button(page, 'Edit Name tags')).toHaveCount(1);
  await expect(button(page, 'Edit Badges')).toHaveCount(0);
  await page.reload();
  await expect(item(page)).toHaveValue('');
  await expect(confirmed(page)).toHaveCount(0);
  await other.close();
});

test('new local typing after an unconfirmed creation can be reconciled without replacing later saved fields @phone', async ({
  page,
}) => {
  const { at, event, visit } = await workshop(page);
  const url = at + '/events/crew-workshop/crew';
  await visit('nora');
  const other = await page.context().newPage();
  await other.goto(event + '/crew');
  await expect(item(other)).toBeVisible();
  await enter(page);
  const gate = await holdMemberResponse(page, url, 'PUT', { beforeCommit: true, status: 503 });
  await button(page, 'Add budget line').press('Enter');
  await gate.held;
  try {
    await page.reload();
    await expect(item(page)).toHaveValue('Badges');
    await plan(page).fill('45.25'); // New unsent work before the first request reached the Worker.
  } finally {
    await gate.remove();
  }
  await returnToMemberTab(other, { url, covered: () => expect(item(other)).toHaveCount(0) });
  await button(other, 'Edit Badges').press('Enter');
  await spent(other).fill('20.75');
  await button(other, 'Save changes').press('Enter');
  await expect(
    other.getByText('DKK 25.00 planned · DKK 20.75 spent', { exact: true }),
  ).toBeVisible();
  // The tab still sees the ID as a new line. Sending its newer edits cannot turn the
  // rejected change into evidence that those new amounts were the committed creation.
  const retry = page.waitForResponse(
    (r) => r.url().endsWith(url) && r.request().method() === 'PUT',
  );
  await button(page, 'Add budget line').press('Enter');
  expect((await retry).status()).toBe(409);
  await expect(confirmed(page)).toBeVisible();
  await page.reload();
  await expect(confirmed(page)).toBeVisible();
  await button(page, 'Use my edits').press('Enter');
  await expect(plan(page)).toHaveValue('45.25');
  await expect(spent(page)).toHaveValue('20.75');
  await button(page, 'Save changes').press('Enter');
  await expect(
    page.getByText('DKK 45.25 planned · DKK 20.75 spent', { exact: true }),
  ).toBeVisible();
  await expect(button(page, 'Edit Badges')).toHaveCount(1);
  await other.close();
});

test('a verified return confirms a committed creation and keeps a genuinely refused creation available to retry @phone', async ({
  page,
}) => {
  const { at, visit } = await workshop(page);
  const url = at + '/events/crew-workshop/crew';
  await visit('nora');
  for (const committed of [false, true]) {
    const name = committed ? 'Printing' : 'Name badges';
    await enter(page);
    await item(page).fill(name);
    const hold = await holdMemberResponse(
      page,
      url,
      'PUT',
      committed ? { status: 503 } : { refuseBeforeCommit: 503 },
    );
    await button(page, 'Add budget line').press('Enter');
    expect(await hold.held).toBe(committed ? 200 : undefined);
    await hold.remove();
    const retry = button(page, 'Try again');
    await expect(retry).toBeVisible();
    await retry.focus();
    await returnToMemberTab(page, {
      url,
      covered: async () => {
        await expect(item(page)).toHaveCount(0);
        await expect(confirmed(page)).toHaveCount(0);
      },
    });
    if (committed) {
      await expect(confirmed(page)).toBeFocused();
      await expect(retry).toHaveCount(0);
      await button(page, 'Continue').press('Enter');
    } else {
      await expect(confirmed(page)).toHaveCount(0);
      await expect(item(page)).toHaveValue(name);
      await expect(button(page, 'Edit ' + name)).toHaveCount(0);
      await retry.press('Enter');
    }
    await expect(item(page)).toBeFocused();
    await expect(item(page)).toHaveValue('');
    await expect(button(page, 'Edit ' + name)).toHaveCount(1);
  }
});
