import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { workshop } from './support/crew-workshop';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const plan = (page: Page) => page.getByLabel('Planned (DKK)');
const spent = (page: Page) => page.getByLabel('Spent (DKK)');
const comparison = (page: Page) => page.getByRole('region', { name: 'Compare changes' });
async function add(page: Page, name: string) {
  await page.getByLabel('Budget item').fill(name);
  await plan(page).fill('12');
  await spent(page).fill('10');
  await button(page, 'Add budget line').press('Enter');
  await expect(button(page, 'Edit ' + name)).toBeVisible();
}

test('two owner tabs reconcile independent and overlapping changes to one budget line without retyping @phone', async ({
  page,
}) => {
  const { visit, event, at, signInAs } = await workshop(page);
  const url = at + '/events/crew-workshop/crew';
  await visit('nora');
  await add(page, 'Room hire');
  await button(page, 'Edit Room hire').press('Enter');
  const other = await page.context().newPage();
  await other.goto(event + '/crew');
  await button(other, 'Edit Room hire').press('Enter');
  await plan(page).fill('82.25');
  await spent(other).fill('24.37');
  const delayed = await holdMemberResponse(page, url, 'PUT', { beforeCommit: true });
  await button(page, 'Save changes').press('Enter');
  await delayed.held;
  try {
    await button(other, 'Save changes').press('Enter');
    await expect(other.getByText('DKK 24.37 spent', { exact: true })).toBeVisible();
  } finally {
    await delayed.remove();
  }
  await expect(comparison(page).getByRole('alert')).toBeFocused();
  await page.reload();
  await expect(comparison(page)).toBeVisible();
  for (const value of ['12.00', '82.25', '24.37', '10.00'])
    await expect(comparison(page).getByText(value, { exact: true })).toBeVisible();
  const keep = button(page, 'Use my edits');
  await keep.focus();
  await returnToMemberTab(page, {
    url,
    covered: async () => {
      await expect(comparison(page)).toHaveCount(0);
    },
  });
  await expect(keep).toBeFocused();
  await keep.press('Enter');
  await expect(
    page.getByText('Your edits are ready. Choose Save changes to apply them.', { exact: true }),
  ).toBeFocused();
  await expect(plan(page)).toHaveValue('82.25');
  await expect(spent(page)).toHaveValue('24.37');
  await button(page, 'Save changes').press('Enter');
  await expect(
    page.getByText('DKK 82.25 planned · DKK 24.37 spent', { exact: true }),
  ).toBeVisible();
  await button(page, 'Edit Room hire').press('Enter');
  await plan(page).fill('90');
  await other.reload();
  await button(other, 'Edit Room hire').press('Enter');
  await plan(other).fill('88');
  await button(other, 'Save changes').press('Enter');
  await expect(other.getByText('DKK 88.00 planned', { exact: true })).toBeVisible();
  await page.reload();
  await expect(comparison(page).getByText('90', { exact: true })).toBeVisible();
  await expect(comparison(page).getByText('88.00', { exact: true })).toBeVisible();
  await returnToMemberTab(page, {
    url,
    switchAccount: async () => {
      await signInAs('carl');
    },
    covered: async () => {
      await expect(comparison(page)).toHaveCount(0);
      await expect(plan(page)).toHaveCount(0);
    },
  });
  await expect(page.getByRole('link', { name: 'Reopen event' })).toBeVisible();
  await visit('nora');
  await button(page, 'Use saved values').press('Enter');
  await expect(page.getByText('Using the saved values.', { exact: true })).toBeFocused();
  await expect(plan(page)).toHaveValue('88.00');
  await expect(spent(page)).toHaveValue('24.37');
  await other.close();
});

test('invalid budget feedback stays with its owner through a foreground check until the offending value changes @phone', async ({
  page,
}) => {
  const { visit, at, signInAs } = await workshop(page);
  const url = at + '/events/crew-workshop/crew';
  await visit('nora');
  await page.getByLabel('Budget item').fill('Travel');
  await plan(page).fill('100');
  await spent(page).fill('1.111');
  await button(page, 'Add budget line').press('Enter');
  const error = page.getByText('Enter a nonnegative amount such as 1.23.');
  await expect(error).toBeVisible();
  await returnToMemberTab(page, {
    url,
    covered: async () => {
      await expect(error).toHaveCount(0);
      await expect(spent(page)).toHaveCount(0);
    },
  });
  await expect(spent(page)).toBeFocused();
  await expect(error).toBeVisible();
  await expect(spent(page)).toHaveAttribute('aria-invalid', 'true');
  await plan(page).fill('50');
  await expect(error).toBeVisible();
  await spent(page).fill('3.333');
  await expect(error).toBeVisible();
  await returnToMemberTab(page, {
    url,
    switchAccount: async () => {
      await signInAs('carl');
    },
    covered: async () => {
      await expect(error).toHaveCount(0);
      await expect(spent(page)).toHaveCount(0);
    },
  });
  await expect(page.getByRole('link', { name: 'Reopen event' })).toBeVisible();
  await visit('nora');
  await spent(page).fill('3.33');
  await expect(error).toHaveCount(0);
  await expect(spent(page)).not.toHaveAttribute('aria-invalid', 'true');
});

test('both row-switch controls and their full labels fit the budget column with keyboard focus @phone', async ({
  page,
}, info) => {
  if (info.project.name === 'verify') await page.setViewportSize({ width: 1440, height: 900 });
  const { visit } = await workshop(page);
  await visit('nora');
  for (const label of ['Refreshments for event volunteers', 'Refreshments'.repeat(9)]) {
    await add(page, label);
    await page.getByLabel('Budget item').fill('Unsubmitted');
    await button(page, 'Edit ' + label).press('Enter');
    await expect(button(page, 'Keep editing')).toBeFocused();
    await page.keyboard.press('Tab');
    const discard = button(page, 'Discard draft and edit ' + label);
    await expect(discard).toBeFocused();
    const area = page.getByRole('region', { name: 'Budget', exact: true });
    const [column, control, words] = await Promise.all([
      area.boundingBox(),
      discard.boundingBox(),
      discard.locator('span').first().boundingBox(),
    ]);
    if (!column || !control || !words)
      throw new Error('The confirmation must have a visible column, button and label.');
    expect(control.width).toBeGreaterThanOrEqual(44);
    expect(control.height).toBeGreaterThanOrEqual(44);
    expect(control.x + control.width).toBeLessThanOrEqual(column.x + column.width + 1);
    expect(words.x + words.width).toBeLessThanOrEqual(control.x + control.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await discard.press('Enter');
    await expect(page.getByLabel('Budget item')).toBeFocused();
    await button(page, 'Cancel').press('Enter');
  }
});

test('a lost acknowledgement followed by another saved edit can be retried and reconciled once @phone', async ({
  page,
}) => {
  const { visit, event, at } = await workshop(page);
  await visit('nora');
  await add(page, 'Travel');
  await button(page, 'Edit Travel').press('Enter');
  await plan(page).fill('27');
  const url = at + '/events/crew-workshop/crew';
  const write = await holdMemberResponse(page, url, 'PUT', { status: 503 });
  await button(page, 'Save changes').press('Enter');
  expect(await write.held).toBe(200);
  const other = await page.context().newPage();
  try {
    await other.goto(event + '/crew');
    await button(other, 'Edit Travel').press('Enter');
    // This tab inherited the last draft. Start from the now committed amount before editing it.
    await button(other, 'Use saved values').press('Enter');
    await plan(other).fill('32');
    await spent(other).fill('11');
    await button(other, 'Save changes').press('Enter');
    await expect(
      other.getByText('DKK 32.00 planned · DKK 11.00 spent', { exact: true }),
    ).toBeVisible();
  } finally {
    await write.remove();
  }
  await button(page, 'Try again').press('Enter');
  await expect(comparison(page).getByRole('alert')).toBeFocused();
  await button(page, 'Use my edits').press('Enter');
  await expect(plan(page)).toHaveValue('27');
  await expect(spent(page)).toHaveValue('11.00');
  await button(page, 'Save changes').press('Enter');
  await expect(
    page.getByText('DKK 27.00 planned · DKK 11.00 spent', { exact: true }),
  ).toBeVisible();
  await expect(button(page, 'Edit Travel')).toHaveCount(1);
  await other.close();
});
