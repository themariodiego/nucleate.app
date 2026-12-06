import { expect, type Page } from '@playwright/test';
import { test } from './support/evidence';
import { workshop } from './support/crew-workshop';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { crewSchema } from '@nucleate/shared/crew';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
async function withRows(page: Page) {
  const crew = await workshop(page);
  const url = crew.at + '/events/crew-workshop/crew';
  const { memberId } = crewSchema.parse(await (await crew.send('GET', url)).json());
  for (const name of ['Room hire', 'Badges', 'Coffee']) {
    await crew.send('PUT', url, {
      kind: 'line',
      expectedMember: memberId,
      id: crypto.randomUUID(),
      name,
      currency: 'DKK',
      planned: 1200,
      spent: 1000,
    });
  }
  await crew.visit('nora');
  return { ...crew, url };
}

test('a new budget line and an edited row survive choosing another row and reloading @phone', async ({
  page,
}) => {
  const { url, visit, event } = await withRows(page);
  const item = page.getByLabel('Budget item');
  for (const content of ['Room hire', 'DKK 30.00 spent', 'Event setup checklist']) {
    await expect(page.getByText(content, { exact: true })).toHaveCSS('font-weight', '400');
  }
  for (const [edit, name] of [
    [false, 'New expense'],
    [true, 'Changed room'],
  ] as const) {
    if (edit) await button(page, 'Edit Room hire').press('Enter');
    await item.fill(name);
    await button(page, 'Edit Coffee').press('Enter');
    await expect(item).toHaveValue(name);
    await button(page, 'Keep editing').press('Enter');
    await expect(item).toBeFocused();
    await button(page, 'Edit Coffee').press('Enter');
    await page.reload();
    await expect(item).toHaveValue(name);
    await visit('carl');
    await expect(item).toHaveCount(0);
    await visit('nora');
    await expect(item).toHaveValue(name);
    await button(page, 'Edit Coffee').press('Enter');
    await button(page, 'Discard draft and edit Coffee').press('Enter');
    await expect(item).toHaveValue('Coffee');
    await button(page, 'Cancel').press('Enter');
  }
  await button(page, 'Edit Room hire').press('Enter');
  await item.fill('Revised hall');
  const write = await holdMemberResponse(page, url, 'PUT');
  await button(page, 'Save changes').press('Enter');
  await write.held;
  try {
    await expect(button(page, 'Edit Badges')).toHaveAttribute('aria-disabled', 'true');
    const other = await page.context().newPage();
    await other.goto(event + '/crew');
    await other.getByRole('button', { name: 'Edit Badges', exact: true }).press('Enter');
    await other
      .getByRole('button', { name: 'Discard draft and edit Badges', exact: true })
      .press('Enter');
    await other.getByLabel('Budget item').fill('New badge wording');
    await other.close();
  } finally {
    write.release();
    await write.delivered;
  }
  await expect(page.getByText('Revised hall', { exact: true })).toBeVisible();
  await page.reload();
  await expect(item).toHaveValue('New badge wording');
});

test('a returning owner keeps the visible keyboard target or the shell control chosen during verification @phone', async ({
  page,
}) => {
  const { url } = await withRows(page);
  const edit = button(page, 'Edit Badges');
  const assertCovered = async () => {
    await expect(edit).toHaveCount(0);
  };
  // The first live connection verifies the roster and can replace the initial row.
  // Establish the visible, focused starting point before exercising the return.
  await expect(async () => {
    await edit.scrollIntoViewIfNeeded();
    await edit.focus();
    await expect(edit).toBeFocused();
    await expect(edit).toBeInViewport();
  }).toPass({ timeout: 5000 });
  const initial = await page.evaluate(() => window.scrollY);
  await returnToMemberTab(page, {
    url,
    covered: assertCovered,
    whileHeld: async () => {
      expect(Math.abs((await page.evaluate(() => window.scrollY)) - initial)).toBeLessThan(4);
    },
  });
  await expect(edit).toBeFocused();
  await expect(edit).toBeInViewport();
  await page.keyboard.press('Tab');
  await expect(button(page, 'Edit Coffee')).toBeFocused();
  await edit.press('Enter');
  const cancel = button(page, 'Cancel');
  await cancel.focus();
  await returnToMemberTab(page, { url, covered: assertCovered });
  await expect(cancel).toBeFocused();
  await cancel.press('Enter');
  await page.getByRole('button', { name: 'Create checklist tasks' }).press('Enter');
  const board = page.getByRole('link', { name: 'Open event tasks on the board' });
  await board.focus();
  await returnToMemberTab(page, { url, covered: assertCovered });
  await expect(board).toBeFocused();
  const shell = page.getByRole('link', { name: 'Home', exact: true }).first();
  await returnToMemberTab(page, {
    url,
    covered: assertCovered,
    whileHeld: async () => {
      await shell.focus();
    },
  });
  await expect(shell).toBeFocused();
});

test('the first crew read reserves the sections of an empty owner workspace without exposing account data @phone', async ({
  page,
}) => {
  const crew = await workshop(page);
  const read = await holdMemberResponse(page, crew.at + '/events/crew-workshop/crew', 'GET');
  await page.goto(crew.event + '/crew');
  const card = page.getByRole('heading', { name: 'Event crew' }).locator('..');
  let pending: number;
  try {
    await read.held;
    await expect(page.getByLabel('Budget item')).toHaveCount(0);
    pending = (await card.boundingBox())?.height ?? 0;
  } finally {
    await read.remove();
  }
  await expect(page.getByLabel('Budget item')).toBeVisible();
  const ready = (await card.boundingBox())?.height ?? 0;
  expect(Math.abs(ready - pending)).toBeLessThan(110);
});
