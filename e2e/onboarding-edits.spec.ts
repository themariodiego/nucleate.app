import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdAnswers } from './support/keyboard';

const custom = 'Meet your chapter buddy';
async function edit(page: Page, slug: string) {
  await page.goto(`/${slug}/onboarding`);
  await page.locator('summary').filter({ hasText: 'Edit checklist' }).click();
}

test('lead edits respond before the server and keep the keyboard through rollback and reorder @phone', async ({
  page,
}) => {
  const { slug } = await gammaWith(page);
  await edit(page, slug);
  const form = page.getByRole('group', { name: 'Edit checklist' });
  const claude = form.getByRole('checkbox', { name: 'Connect Claude' });
  const first = form.getByRole('checkbox').first();
  const gate = await holdAnswers(page, '**/onboarding/manage');
  await claude.press('Space');
  await gate.requested;
  await expect(claude).not.toBeChecked();
  await expect(claude).toBeFocused();
  await first.focus();
  gate.answer(false);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(claude).toBeChecked();
  await expect(first).toBeFocused();
  const title = await form.getByRole('listitem').nth(1).locator('label').innerText();
  const move = form.getByRole('button', { name: `Move ${title} earlier` });
  const reorder = await holdAnswers(page, '**/onboarding/manage');
  await move.press('Enter');
  await reorder.requested;
  await expect(first).toHaveAccessibleName(title);
  await expect(first).toBeFocused();
  reorder.answer(true);
  await expect(form).not.toHaveAttribute('aria-busy', 'true');
  await expect(first).toBeFocused();
  await edit(page, slug);
  await expect(first).toHaveAccessibleName(title);
});

test('a lost custom-step response preserves the scoped draft and retry ID', async ({ page }) => {
  const { slug, signInAs } = await gammaWith(page, { nora: 'lead' });
  await edit(page, slug);
  const field = page.getByLabel('New custom step');
  const add = page.getByRole('button', { name: 'Add step', exact: true });
  const held = await holdAnswers(page, '**/onboarding/manage');
  await field.fill(custom);
  await add.press('Enter');
  await held.requested;
  await expect(page.getByRole('checkbox', { name: custom })).toBeVisible();
  await expect(add).toBeFocused();
  held.answer(false);
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('checkbox', { name: custom })).toHaveCount(0);
  await expect(field).toHaveValue(custom);
  const ids: string[] = [];
  await page.route('**/onboarding/manage', async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    ids.push((route.request().postDataJSON() as { id: string }).id);
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    if (ids.length === 1) await route.abort();
    else await route.fulfill({ response });
  });
  await add.press('Enter');
  await expect(page.getByRole('alert')).toBeVisible();
  await signInAs('nora');
  await edit(page, slug);
  await expect(field).toHaveValue('');
  const other = await gammaWith(page);
  await edit(page, other.slug);
  await expect(field).toHaveValue('');
  await signInAs('greta');
  await edit(page, slug);
  await expect(field).toHaveValue(custom);
  await add.press('Enter');
  await expect(field).toHaveValue('');
  await expect(add).toBeFocused();
  expect(ids).toEqual([expect.any(String), ids[0]]);
  await edit(page, slug);
  await expect(page.getByRole('checkbox', { name: custom })).toHaveCount(1);
  await expect(field).toHaveValue('');
});

test('a custom completion updates the count immediately and preserves intentional focus through refusal and retry @phone', async ({
  page,
}) => {
  const { slug, at, send, signInAs } = await gammaWith(page, { nora: 'member' });
  await send('PATCH', at + '/onboarding/manage', {
    kind: 'add',
    id: crypto.randomUUID(),
    title: custom,
  });
  await signInAs('nora');
  await page.goto(`/${slug}/home`);
  const list = page.getByRole('region', { name: 'Your first steps' });
  const row = list.getByRole('listitem').filter({ hasText: custom });
  const button = row.getByRole('button');
  for (const success of [false, true]) {
    const gate = await holdAnswers(page, '**/onboarding/steps/*/done');
    await button.press('Enter');
    await gate.requested;
    await expect(list).toContainText('2 of 6 complete');
    const complete = row.getByText(custom, { exact: true });
    await expect(complete).toBeFocused();
    await expect(complete).toHaveAccessibleDescription('Complete');
    const elsewhere = list.getByRole('link', { name: 'Claim a first task' });
    if (success) await elsewhere.focus();
    gate.answer(success);
    if (success) {
      await expect(row).not.toHaveAttribute('aria-busy', 'true');
      await expect(elsewhere).toBeFocused();
    } else {
      await expect(row.getByRole('alert')).toBeVisible();
      await expect(list).toContainText('1 of 6 complete');
      await expect(button).toBeFocused();
    }
  }
  await page.reload();
  await expect(list).toContainText('2 of 6 complete');
});

test('a refused Add returns the keyboard from the removed row and respects a move away @phone', async ({
  page,
}, info) => {
  if (info.project.name === 'verify') await page.setViewportSize({ width: 1440, height: 900 });
  const { slug } = await gammaWith(page);
  await edit(page, slug);
  const field = page.getByLabel('New custom step');
  const add = page.getByRole('button', { name: 'Add step', exact: true });
  const elsewhere = page.getByRole('checkbox', { name: 'Connect Claude' });
  await field.fill(custom);
  for (const leaveRow of [false, true]) {
    const gate = await holdAnswers(page, '**/onboarding/manage');
    await add.press('Enter');
    await gate.requested;
    const move = page.getByRole('button', { name: `Move ${custom} earlier` });
    await move.focus();
    await expect(move).toBeFocused();
    if (leaveRow) await elsewhere.focus();
    gate.answer(false);
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(move).toHaveCount(0);
    await expect(field).toHaveValue(custom);
    await expect(leaveRow ? elsewhere : field).toBeFocused();
  }
});

test('an unavailable Add step keeps its keyboard stop and disabled appearance under hover and press @phone', async ({
  page,
}, info) => {
  if (info.project.name === 'verify') await page.setViewportSize({ width: 1440, height: 900 });
  const { slug } = await gammaWith(page);
  await edit(page, slug);
  const field = page.getByLabel('New custom step');
  const add = page.getByRole('button', { name: 'Add step', exact: true });
  const quiet = async () => {
    await expect(add).toHaveCSS('background-color', 'rgb(229, 231, 234)');
    await expect(add).toHaveCSS('color', 'rgb(91, 97, 110)');
    await expect(add).toHaveCSS('cursor', 'not-allowed');
    await expect(add).toHaveCSS('scale', 'none');
  };
  await field.focus();
  await page.keyboard.press('Tab');
  await expect(add).toBeFocused();
  await expect(add).toBeDisabled();
  await quiet();
  await add.hover({ force: true });
  await quiet();
  await page.keyboard.down('Space');
  await quiet();
  await page.keyboard.up('Space');
  await expect(add).toBeFocused();
  await field.fill(custom);
  await page.mouse.move(0, 0);
  await expect(add).toBeEnabled();
  await expect(add).toHaveCSS('background-color', 'rgb(0, 0, 0)');
});
