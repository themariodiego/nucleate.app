import { expect, type Locator, type Page } from '@playwright/test';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { dateIn, dayOfDate } from '@nucleate/shared';
import { copenhagen, gammaWith, ownPage, startingTasks, written } from './support/gamma';
import { misfits } from './support/measure';

const onPhone = { width: phone.viewport.width, height: phone.viewport.height };
const narrowest = { width: 320, height: 568 };
const desktop = { width: 1280, height: 720 };
/** A day some weeks from now, as a date is kept, and as a person reads it on Copenhagen's clock. */
const due = dateIn(new Date(Date.now() + 30 * 86_400_000), copenhagen);
const dueWords = `Due ${dayOfDate(due, copenhagen)}`;

/** The four columns of the board, with the name of each one's list. */
const columns = {
  Open: 'Open tasks',
  'In progress': 'Tasks in progress',
  'In review': 'Tasks in review',
  Done: 'Done tasks',
};
type Column = keyof typeof columns;
/** A column's heading on a computer, which carries its count: "Open 4". */
const heading = (page: Page, column: Column) =>
  page.getByRole('heading', { level: 2, name: new RegExp(`^${column} \\d+$`) });
/** A column on a computer: the region its heading names. */
const column = (page: Page, name: Column) =>
  page.getByRole('region', { name: new RegExp(`^${name} \\d+$`) });
/** A column's name on a phone, in the row of them: "Open 4". */
const tab = (page: Page, name: Column) =>
  page.getByRole('tab', { name: new RegExp(`^${name} \\d+$`) });
const list = (page: Page, name: Column) => page.getByRole('list', { name: columns[name] });
const rowOf = (page: Page, name: Column, task: string) =>
  list(page, name)
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: task }) });
/** Holds a column to exactly these tasks, in this order. */
const expectTitles = (page: Page, name: Column, titles: string[]) =>
  expect(list(page, name).getByRole('link')).toHaveText(titles);
const filter = {
  team: (page: Page) => page.getByLabel('Team', { exact: true }),
  size: (page: Page) => page.getByLabel('Size', { exact: true }),
  mine: (page: Page) => page.getByRole('button', { name: 'Mine' }),
};

/** Brings a thing into the window, as a person scrolling to it would, and names it for the film. */
async function seen(thing: Locator) {
  await thing.scrollIntoViewIfNeeded();
  return closeUp(thing);
}

/** Opens Gamma's Board and waits until it has the chapter's tasks. */
async function openBoard(page: Page, slug: string) {
  await page.goto(`/${slug}/board`);
  await expect(page.getByRole('heading', { level: 1, name: 'Board' })).toBeVisible();
  await expect(page.getByRole('main').locator('[aria-busy="true"]')).toHaveCount(0);
}

/** Whether the page is the one that was opened, and not loaded anew since `mark` was set. */
const mark = (page: Page) =>
  page.evaluate(() => {
    Object.assign(window, { openedOnce: true });
  });
const stillTheSamePage = (page: Page) =>
  page.evaluate(() => 'openedOnce' in window && performance.getEntriesByType('navigation').length);

test('AC1: I see the columns Open, In progress, In review and Done with their tasks and a count each', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const room = 'Book a room for the spring meetup';
  const events = (await gamma.kept()).teams[0]?.id ?? null;
  await gamma.task({
    ...{ title: room, why: 'No room, no meetup.', done: 'Booked.', state: 'open' },
    teamId: events,
    size: 'large',
    due,
  });

  await test.step('Greta, a lead of Gamma, opens Board: four columns side by side', async () => {
    await page.setViewportSize(desktop);
    await openBoard(page, gamma.slug);
    for (const name of Object.keys(columns) as Column[]) {
      await expect(column(page, name)).toBeVisible();
    }
    // The board has the room four columns need: wider than a form's column.
    const board = await column(page, 'Open')
      .locator('xpath=ancestor::*[contains(@class, "rounded-card")][1]')
      .boundingBox();
    expect(board?.width).toBeGreaterThan(900);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Open counts its tasks: the three the chapter started with and the one Greta published', async () => {
    await expect(closeUp(heading(page, 'Open'))).toHaveText('Open 4');
    await expectTitles(page, 'Open', [...startingTasks, room]);
  });
  await test.step('Each card says its team, its size and its due date', async () => {
    const row = await seen(rowOf(page, 'Open', room));
    await expect(row).toContainText('Events');
    await expect(row).toContainText('Large');
    await expect(row).toContainText(dueWords);
  });
  for (const [name, says] of [
    ['In progress', 'Nothing in progress'],
    ['In review', 'Nothing in review'],
    ['Done', 'Nothing done yet'],
  ] as const) {
    await test.step(`${name} counts nothing yet, and says what will be here`, async () => {
      await expect(closeUp(heading(page, name))).toHaveText(`${name} 0`);
      await expect(closeUp(column(page, name).getByText(says))).toBeVisible();
    });
  }
  await test.step('Nora, a member, sees the same four columns and counts', async () => {
    await gamma.signInAs('nora');
    await openBoard(page, gamma.slug);
    await expect(closeUp(heading(page, 'Open'))).toHaveText('Open 4');
    for (const name of ['In progress', 'In review', 'Done'] as const) {
      await expect(heading(page, name)).toHaveText(`${name} 0`);
    }
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: I filter by team, by size and by mine, and my filter is still there when I come back', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const events = (await gamma.kept()).teams[0]?.id ?? null;
  const room = 'Book a room for the spring meetup';
  const posters = 'Print posters for the talk';
  const quiz = 'Run a quiz night for new members';
  // The first task every chapter starts with is small, as the posters are.
  const [welcomePost = ''] = startingTasks;
  const clear = { why: 'It matters.', done: 'It is done.' };
  await gamma.task({ title: room, ...clear, teamId: events, size: 'large', state: 'open' });
  await gamma.task({ title: posters, ...clear, size: 'small', state: 'open' });
  await gamma.signInAs('nora');
  const suggested = await gamma.task({ title: quiz, ...clear, state: 'suggested' });
  await gamma.signInAs('greta');
  await gamma.send(
    'PUT',
    `${gamma.at}/tasks/${suggested.id}`,
    written({ ...suggested, state: 'open' }),
  );

  await test.step('Greta opens Board: six open tasks, and the filters above the columns', async () => {
    await page.setViewportSize(desktop);
    await openBoard(page, gamma.slug);
    await expect(heading(page, 'Open')).toHaveText('Open 6');
    await expect(filter.team(page)).toBeVisible();
    await expect(filter.size(page)).toBeVisible();
    await expect(filter.mine(page)).toHaveAttribute('aria-pressed', 'false');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('By team: Events leaves the one task of that team', async () => {
    await filter.team(page).selectOption({ label: 'Events' });
    await expect(closeUp(heading(page, 'Open'))).toHaveText('Open 1');
    await expectTitles(page, 'Open', [room]);
  });
  await test.step('By size: Small, with every team, leaves the two small tasks', async () => {
    await filter.team(page).selectOption({ label: 'All teams' });
    await filter.size(page).selectOption({ label: 'Small' });
    await expect(closeUp(list(page, 'Open'))).toContainText(posters);
    await expectTitles(page, 'Open', [welcomePost, posters]);
    await expect(heading(page, 'Open')).toHaveText('Open 2');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Nora, a member, presses Mine: the task she suggested, and no other', async () => {
    await gamma.signInAs('nora');
    await openBoard(page, gamma.slug);
    await expect(heading(page, 'Open')).toHaveText('Open 6');
    await filter.mine(page).click();
    await expect(filter.mine(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(closeUp(list(page, 'Open'))).toContainText(quiz);
    await expectTitles(page, 'Open', [quiz]);
  });
  await test.step('She comes back: Mine is still on', async () => {
    await page.reload();
    await expect(page.getByRole('main').locator('[aria-busy="true"]')).toHaveCount(0);
    await expect(closeUp(filter.mine(page))).toHaveAttribute('aria-pressed', 'true');
    await expect(heading(page, 'Open')).toHaveText('Open 1');
  });
  await test.step('Also by way of Home and back', async () => {
    const places = page.getByRole('navigation', { name: 'Places' });
    await places.getByRole('link', { name: 'Home' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeVisible();
    await places.getByRole('link', { name: 'Board' }).click();
    await expect(closeUp(heading(page, 'Open'))).toHaveText('Open 1');
    await expect(filter.mine(page)).toHaveAttribute('aria-pressed', 'true');
  });
  await test.step('Greta’s filter is her own: Small is still chosen for her, and Mine is off', async () => {
    await gamma.signInAs('greta');
    await openBoard(page, gamma.slug);
    await expect(closeUp(filter.size(page)).locator('option:checked')).toHaveText('Small');
    await expect(filter.mine(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(heading(page, 'Open')).toHaveText('Open 2');
  });
  await test.step('Any size again: all six', async () => {
    await filter.size(page).selectOption({ label: 'Any size' });
    await expect(closeUp(heading(page, 'Open'))).toHaveText('Open 6');
  });
});

test('AC3: on a phone I see one column at a time and can move between them', async ({ page }) => {
  const gamma = await gammaWith(page);
  const tabs = page.getByRole('tablist', { name: 'Columns' });
  const shown = page.getByRole('tabpanel');

  await test.step('Greta opens Board on her phone: the column names in a row, Open first', async () => {
    await page.setViewportSize(onPhone);
    await openBoard(page, gamma.slug);
    await expect(tabs.getByRole('tab')).toHaveText([
      'Open 3',
      'In progress 0',
      'In review 0',
      'Done 0',
    ]);
    await expect(tab(page, 'Open')).toHaveAttribute('aria-selected', 'true');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('One column at a time: Open, with its three tasks', async () => {
    await expect(shown).toHaveCount(1);
    await expect(shown).toHaveAccessibleName('Open 3');
    await expectTitles(page, 'Open', startingTasks);
    await expect(closeUp(rowOf(page, 'Open', startingTasks[0] ?? ''))).toBeVisible();
    for (const name of ['In progress', 'In review', 'Done'] as const) {
      await expect(list(page, name)).toHaveCount(0);
    }
  });
  await test.step('In review: that column takes Open’s place', async () => {
    await tab(page, 'In review').click();
    await expect(shown).toHaveAccessibleName('In review 0');
    await expect(closeUp(shown)).toContainText('Nothing in review');
    await expect(list(page, 'Open')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The arrow keys move along the row: right to Done', async () => {
    await tab(page, 'In review').focus();
    await page.keyboard.press('ArrowRight');
    await expect(tab(page, 'Done')).toBeFocused();
    await expect(closeUp(shown)).toContainText('Nothing done yet');
  });
  await test.step('And left, twice, to In progress', async () => {
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await expect(tab(page, 'In progress')).toBeFocused();
    await expect(closeUp(shown)).toContainText('Nothing in progress');
    await expect(tab(page, 'In progress')).toHaveAttribute('aria-selected', 'true');
  });
  await test.step('On the narrowest phone the row and the column stand inside the window', async () => {
    await page.setViewportSize(narrowest);
    await tab(page, 'Open').click();
    await expect(closeUp(tabs)).toBeVisible();
    await expect(list(page, 'Open')).toBeVisible();
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page);
  });
});

test('AC4: when someone else moves a task, my board shows it within a few seconds without reloading', async ({
  page,
  playwright,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const badges = 'Order name badges for the meetup';
  const quiz = 'Run a quiz night for new members';
  const clear = { why: 'It matters.', done: 'It is done.' };
  // Nora suggests a task; Carl keeps a draft. Each acts from their own browser.
  await gamma.signInAs('nora');
  const suggested = await gamma.task({ title: quiz, ...clear, state: 'suggested' });
  await gamma.signInAs('carl');
  const draft = await gamma.task({ title: badges, ...clear, state: 'draft' });
  const carl = await playwright.request.newContext({
    baseURL: test.info().project.use.baseURL ?? '',
    storageState: { cookies: await page.context().cookies(), origins: [] },
    extraHTTPHeaders: ownPage(),
  });
  const carlMoves = async (id: string, task: typeof draft) => {
    const moved = await carl.put(`${gamma.at}/tasks/${id}`, {
      data: written({ ...task, state: 'open' }),
    });
    expect(moved.status()).toBe(200);
  };
  await gamma.signInAs('nora');

  await test.step('Nora has Board open on her computer: three open tasks', async () => {
    await page.setViewportSize(desktop);
    await openBoard(page, gamma.slug);
    await expect(heading(page, 'Open')).toHaveText('Open 3');
    await mark(page);
  });
  await test.step('Meanwhile Carl, a coordinator, publishes his draft from his own browser', async () => {
    await carlMoves(draft.id, draft);
    await caption(page, 'Carl published “Order name badges for the meetup” from another browser');
  });
  await test.step('Within a few seconds Nora’s board shows it, and Open counts four', async () => {
    await expect(await seen(rowOf(page, 'Open', badges))).toBeVisible({ timeout: 5000 });
    await expect(closeUp(heading(page, 'Open'))).toHaveText('Open 4');
  });
  await test.step('Nothing was reloaded: it is the same page she opened', async () => {
    expect(await stillTheSamePage(page)).toBe(1);
    await caption(
      page,
      'The page was not loaded anew: the board heard of the change and asked for the tasks',
    );
  });
  await test.step('Carl publishes Nora’s suggestion: it moves onto her board as she watches', async () => {
    await carlMoves(suggested.id, suggested);
    await expect(await seen(rowOf(page, 'Open', quiz))).toBeVisible({ timeout: 5000 });
    await expect(heading(page, 'Open')).toHaveText('Open 5');
  });
  await test.step('And under Your suggestions she reads that it was published', async () => {
    const hers = page.getByRole('list', { name: 'Your suggestions' });
    const row = hers.getByRole('listitem').filter({ hasText: quiz });
    await expect(row).toContainText(quiz);
    await expect(await seen(row.getByText('Published. It is on the board.'))).toBeVisible();
    expect(await stillTheSamePage(page)).toBe(1);
    await expectNoAccessibilityViolations(page);
  });
  await carl.dispose();
});

test('Open lists tasks in the order they were published, not written', async ({ page }) => {
  const gamma = await gammaWith(page);
  const clear = { why: 'It matters.', done: 'It is done.' };
  const first = await gamma.task({
    title: 'Written first, published last',
    ...clear,
    state: 'draft',
  });
  await gamma.task({ title: 'Written second, published first', ...clear, state: 'open' });
  await gamma.send('PUT', `${gamma.at}/tasks/${first.id}`, written({ ...first, state: 'open' }));
  await openBoard(page, gamma.slug);
  await expectTitles(page, 'Open', [
    ...startingTasks,
    'Written second, published first',
    'Written first, published last',
  ]);
});

test('A lead is told near the top what waits on them, and the keyboard follows a pressed row to the task', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const clear = { why: 'It matters.', done: 'It is done.' };
  await gamma.signInAs('nora');
  await gamma.task({ title: 'Run a quiz night', ...clear, state: 'suggested' });
  await gamma.signInAs('greta');
  await gamma.task({ title: 'Order badges', ...clear, state: 'draft' });
  await openBoard(page, gamma.slug);

  // The cue stands in the first card, before the board, and leads to what waits.
  const cue = page.getByRole('link', { name: '2 drafts and suggestions wait below.' });
  await expect(cue).toBeVisible();
  await cue.click();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Drafts and suggestions' }),
  ).toBeFocused();

  // A row pressed by keyboard: the task's title takes the keyboard, from where Tab goes on.
  const [first = ''] = startingTasks;
  await rowOf(page, 'Open', first).getByRole('link').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: first })).toBeFocused();
  await page.goBack();
  await expect(heading(page, 'Open')).toBeVisible();
  // The same for a draft, which opens as the form.
  const drafts = page.getByRole('list', { name: 'Drafts and suggestions' });
  await drafts.getByRole('link', { name: 'Order badges' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Draft' })).toBeFocused();

  // A member has no such cue: nothing waits on them.
  await gamma.signInAs('nora');
  await openBoard(page, gamma.slug);
  await expect(page.getByRole('link', { name: /wait below/ })).toHaveCount(0);
});

test('A filter that leaves a column empty says so, and the chosen column and Mine keep a mark where a contrast theme takes their fill', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await page.setViewportSize(onPhone);
  await openBoard(page, gamma.slug);
  await filter.mine(page).click();
  await expect(page.getByRole('tabpanel')).toContainText('No tasks here match your filter.');
  await expect(tab(page, 'Open')).toHaveText('Open 0');

  const marks = (thing: Locator) =>
    thing.evaluate((drawn) => getComputedStyle(drawn).textDecorationLine);
  // At rest the fill says which: black on the chosen one, white on the others.
  expect(await marks(tab(page, 'Open'))).toBe('none');
  await page.emulateMedia({ forcedColors: 'active' });
  // The theme takes the fills away; the chosen column and the pressed chip are underlined instead.
  expect(await marks(tab(page, 'Open'))).toBe('underline');
  expect(await marks(tab(page, 'Done'))).toBe('none');
  expect(await marks(filter.mine(page))).toBe('underline');
  await filter.mine(page).click();
  expect(await marks(filter.mine(page))).toBe('none');
  await page.emulateMedia({ forcedColors: null });
  await expectNoAccessibilityViolations(page);
});

test('The board waits in its own shape, and says when the tasks could not be loaded', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const main = page.getByRole('main');
  for (const size of [desktop, onPhone]) {
    await page.setViewportSize(size);
    const held: (() => Promise<void>)[] = [];
    await page.route(`**${gamma.at}/tasks`, (route) => void held.push(() => route.continue()));
    await page.goto(`/${gamma.slug}/board`);
    const waiting = main.locator('[aria-busy="true"]');
    await expect(waiting).toBeVisible();
    await expect.poll(() => held.length).toBeGreaterThan(0);
    await expect(main.getByRole('list')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
    for (const release of held.splice(0)) await release();
    await page.unroute(`**${gamma.at}/tasks`);
    await expect(waiting).toHaveCount(0);
  }
  await page.route(`**${gamma.at}/tasks`, (route) => route.abort());
  await page.goto(`/${gamma.slug}/board`);
  await expect(page.getByText('The tasks could not be loaded.')).toBeVisible();
  await expectNoAccessibilityViolations(page);
});
