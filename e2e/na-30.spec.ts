import { expect, type Locator, type Page } from '@playwright/test';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { gammaWith, names, ownPage, startingTasks } from './support/gamma';
import { misfits } from './support/measure';

const onPhone = { width: phone.viewport.width, height: phone.viewport.height };
const narrowest = { width: 320, height: 568 };
const desktop = { width: 1280, height: 720 };
const [welcomePost = '', meetup = '', partners = ''] = startingTasks;
const clear = { why: 'It matters.', done: 'It is done.' };

type Column = 'Open' | 'In progress';
/** A column's heading on a computer, which carries its count: "In progress 1". */
const heading = (page: Page, column: Column) =>
  page.getByRole('heading', { level: 2, name: new RegExp(`^${column} \\d+( of \\d+)?$`) });
/** A task's row in a column of the board on a computer. */
const rowOf = (page: Page, column: Column, task: string) =>
  page
    .getByRole('region', { name: new RegExp(`^${column} \\d+( of \\d+)?$`) })
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: task }) });
const title = (page: Page, words: string) => page.getByRole('heading', { level: 1, name: words });
const claim = (page: Page) => page.getByRole('button', { name: 'Claim task' });
const giveBack = (page: Page) => page.getByRole('button', { name: 'Give back' });
const assignTo = (page: Page) => page.getByLabel('Assign to', { exact: true });
/** Where the task stands, on its own page: who holds it, or who gave it back and why. */
const standing = (page: Page) => page.getByRole('group', { name: 'About this task' });
/** What the page says when a press on it was refused. */
const refusal = (page: Page) => page.getByRole('alert');

/** Brings a thing into the window, as a person scrolling to it would, and names it for the film. */
async function seen(thing: Locator) {
  await thing.scrollIntoViewIfNeeded();
  return closeUp(thing);
}

/** Opens Gamma's Board at desktop size and waits until it has the chapter's tasks. */
async function openBoard(page: Page, slug: string) {
  await page.setViewportSize(desktop);
  await page.goto(`/${slug}/board`);
  await expect(page.getByRole('list', { name: 'Open tasks' })).toBeVisible();
}

/** Opens one task's page and waits until it is read. */
async function openTask(page: Page, slug: string, id: string, named: string) {
  await page.goto(`/${slug}/task/${id}`);
  await expect(title(page, named)).toBeVisible();
}

/** The id of one of Gamma's tasks, by its title, as whoever is signed in is told it. */
async function idOf(gamma: Awaited<ReturnType<typeof gammaWith>>, named: string) {
  const task = (await gamma.kept()).tasks.find(({ title: one }) => one === named);
  if (!task) throw new Error(`Gamma has no task “${named}”.`);
  return task.id;
}

/** Claims a task as whoever is signed in, as their page would. */
const claimed = (gamma: Awaited<ReturnType<typeof gammaWith>>, id: string, status = 200) =>
  gamma.send('POST', `${gamma.at}/tasks/${id}/claim`, {}, status);

test('AC1: I open a task, read what done looks like and claim it; it moves to In progress under my name', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const id = await idOf(gamma, meetup);

  await test.step('Nora, a member of Gamma, opens Board and presses a task', async () => {
    await openBoard(page, gamma.slug);
    await expect(heading(page, 'In progress')).toHaveText('In progress 0');
    await rowOf(page, 'Open', meetup).getByRole('link', { name: meetup }).click();
    await expect(title(page, meetup)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She reads what done looks like', async () => {
    await expect(closeUp(page.getByRole('region', { name: 'What done looks like' }))).toContainText(
      'A date, a place and a short agenda are agreed',
    );
  });
  await test.step('Claim task: the task is hers', async () => {
    await claim(page).click();
    await expect(closeUp(standing(page))).toContainText('You hold this task.');
    await expect(claim(page)).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
    // The keyboard went to Give back, at the foot of the card, and the line is at the top.
    await caption(page, 'Claimed: the task says that Nora holds it', 'bottom');
  });
  await test.step('On Board it stands under In progress, with her name', async () => {
    await openBoard(page, gamma.slug);
    const row = await seen(rowOf(page, 'In progress', meetup));
    await expect(row).toContainText(names.nora);
    await expect(heading(page, 'In progress')).toHaveText('In progress 1');
    await expect(heading(page, 'Open')).toHaveText('Open 2');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Mine shows the task she holds', async () => {
    await page.getByRole('button', { name: 'Mine' }).click();
    await expect(closeUp(heading(page, 'In progress'))).toHaveText('In progress 1 of 1');
    await expect(heading(page, 'Open')).toHaveText('Open 0 of 2');
  });
  await test.step('On a phone the task reads the same, and nothing sticks out', async () => {
    for (const size of [onPhone, narrowest]) {
      await page.setViewportSize(size);
      await openTask(page, gamma.slug, id, meetup);
      await expect(standing(page)).toContainText('You hold this task.');
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    // On a phone the logotype heads the screen: the caption goes along the bottom.
    await caption(page, 'At 390 and 320 wide the task reads the same', 'bottom');
  });
});

test('AC2: I can hold at most three tasks; a fourth claim tells me why not', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const posters = 'Print posters for the talk';
  await gamma.task({ title: posters, ...clear, state: 'open' });
  await gamma.signInAs('nora');
  for (const named of [welcomePost, meetup, partners])
    await claimed(gamma, await idOf(gamma, named));

  await test.step('Nora holds three tasks: In progress counts them', async () => {
    await openBoard(page, gamma.slug);
    await expect(closeUp(heading(page, 'In progress'))).toHaveText('In progress 3');
    await expect(heading(page, 'Open')).toHaveText('Open 1');
  });
  await test.step('She opens the fourth and presses Claim task', async () => {
    await rowOf(page, 'Open', posters).getByRole('link', { name: posters }).click();
    await expect(title(page, posters)).toBeVisible();
    await claim(page).click();
  });
  await test.step('The page says why not, and the task stays open', async () => {
    await expect(closeUp(refusal(page))).toHaveText(
      'You hold three tasks already. Give one back to claim this one.',
    );
    await expect(claim(page)).toBeVisible();
    await expectNoAccessibilityViolations(page);
    // The sentence is words, not a colour: a contrast theme leaves it as it is.
    await page.emulateMedia({ forcedColors: 'active' });
    await expect(refusal(page)).toBeVisible();
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page, { underTheme: true });
    await page.emulateMedia({ forcedColors: null });
  });
  await test.step('Board: still three in progress', async () => {
    await openBoard(page, gamma.slug);
    await expect(closeUp(heading(page, 'In progress'))).toHaveText('In progress 3');
  });
  await test.step('And the fourth still stands under Open', async () => {
    await expect(closeUp(heading(page, 'Open'))).toHaveText('Open 1');
    await expect(await seen(rowOf(page, 'Open', posters))).toBeVisible();
  });
});

test('AC3: I give a task back with a short reason, and it returns to Open', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const id = await idOf(gamma, partners);
  await claimed(gamma, id);
  const reason = 'No time this week.';
  const field = page.getByLabel('Why you give it back', { exact: true });

  await test.step('Nora opens a task she holds', async () => {
    await page.setViewportSize(desktop);
    await openTask(page, gamma.slug, id, partners);
    await expect(closeUp(standing(page))).toContainText('You hold this task.');
  });
  await test.step('Give back without a reason: the page asks for one', async () => {
    await giveBack(page).click();
    await expect(closeUp(page.getByText('Say why, in a few words.'))).toBeVisible();
    await expect(field).toBeFocused();
  });
  await test.step('A short reason', async () => {
    await field.fill(reason);
    await expect(closeUp(field)).toHaveValue(reason);
  });
  await test.step('Give back', async () => {
    await giveBack(page).click();
    await expect(page.getByText('Task given back.')).toBeVisible();
  });
  await test.step('It is open again, and the page says who gave it back and why', async () => {
    await expect(closeUp(standing(page))).toContainText(`Given back by ${names.nora}: “${reason}”`);
    await expect(claim(page)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('On Board, Open counts three again', async () => {
    await openBoard(page, gamma.slug);
    await expect(closeUp(heading(page, 'Open'))).toHaveText('Open 3');
    await expect(heading(page, 'In progress')).toHaveText('In progress 0');
  });
  await test.step('And the task stands under Open', async () => {
    await expect(await seen(rowOf(page, 'Open', partners))).toBeVisible();
  });
});

test('AC4: a lead or coordinator can assign a task to someone, who is told', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const id = await idOf(gamma, welcomePost);
  const notifications = page.getByRole('list', { name: 'Notifications' });

  await test.step('Greta, a lead, opens an open task: she can assign it', async () => {
    await page.setViewportSize(desktop);
    await openTask(page, gamma.slug, id, welcomePost);
    await expect(closeUp(assignTo(page))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She chooses Nora and presses Assign', async () => {
    await assignTo(page).selectOption({ label: names.nora });
    await page.getByRole('button', { name: 'Assign', exact: true }).click();
    await expect(page.getByText(`Assigned to ${names.nora}.`)).toBeVisible();
  });
  await test.step('The task is held by Nora', async () => {
    await expect(closeUp(standing(page))).toContainText(`Held by ${names.nora}.`);
    // The control she pressed is gone with the open task: the keyboard is on what stands there
    // now, which for a lead is the first control for a task somebody holds (answer A36).
    await expect(page.locator(':focus')).toHaveText('Give back');
    await expectNoAccessibilityViolations(page);
    // The keyboard took the window down to Give back: the line is at the top.
    await caption(page, 'Assigned: the task says that Nora holds it', 'bottom');
  });
  const posters = await gamma.task({ title: 'Print posters', ...clear, state: 'open' });
  await test.step('Carl, a coordinator, can assign too', async () => {
    await gamma.signInAs('carl');
    await openTask(page, gamma.slug, posters.id, posters.title);
    await expect(closeUp(assignTo(page))).toBeVisible();
  });
  await test.step('Nora, a member, cannot: she can claim, and nothing more', async () => {
    await gamma.signInAs('nora');
    await openTask(page, gamma.slug, posters.id, posters.title);
    await expect(assignTo(page)).toHaveCount(0);
    await expect(closeUp(claim(page))).toBeVisible();
  });
  await test.step('Nora is told on Home: a notification names the task and who assigned it', async () => {
    await page.goto(`/${gamma.slug}/home`);
    const row = notifications.getByRole('listitem').filter({ hasText: welcomePost });
    await expect(await seen(row)).toContainText(`${names.greta} assigned you “${welcomePost}”.`);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('On a phone too, and nothing sticks out', async () => {
    await page.setViewportSize(onPhone);
    await page.goto(`/${gamma.slug}/home`);
    await expect(
      notifications.getByRole('listitem').filter({ hasText: welcomePost }),
    ).toBeVisible();
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The notification leads to the task, which is hers', async () => {
    await notifications.getByRole('link', { name: welcomePost }).click();
    await expect(title(page, welcomePost)).toBeVisible();
    await expect(closeUp(standing(page))).toContainText('You hold this task.');
  });
  await test.step('On Board it stands under In progress with her name', async () => {
    await openBoard(page, gamma.slug);
    await expect(await seen(rowOf(page, 'In progress', welcomePost))).toContainText(names.nora);
  });
});

test('AC5: if two people claim at the same moment, one gets it and the other is told it has gone', async ({
  page,
  browser,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const id = await idOf(gamma, meetup);
  // Carl acts from a browser of his own, with his own session; Nora's is the page, which is filmed.
  await gamma.signInAs('carl');
  const carlsBrowser = await browser.newContext({ baseURL: test.info().project.use.baseURL ?? '' });
  await carlsBrowser.addCookies(await page.context().cookies());
  const carlsPage = await carlsBrowser.newPage();
  await gamma.signInAs('nora');
  const claimAt = `${gamma.at}/tasks/${id}/claim`;
  /** Holds a page's claim as it leaves the browser, and says when it has, so that both can be let go together. */
  const held = (whose: Page) => {
    let letGo!: () => Promise<void>;
    const arrived = new Promise<void>((resolve) => {
      void whose.route(`**${claimAt}`, (route) => {
        letGo = () => route.continue();
        resolve();
      });
    });
    const answer = whose.waitForResponse(
      (response) => response.url().endsWith(claimAt) && response.request().method() === 'POST',
    );
    return { arrived, letGo: () => letGo(), answer };
  };

  await test.step('Nora and Carl each have the open task in front of them', async () => {
    await page.setViewportSize(desktop);
    await openTask(page, gamma.slug, id, meetup);
    await expect(claim(page)).toBeVisible();
    await carlsPage.setViewportSize(desktop);
    await openTask(carlsPage, gamma.slug, id, meetup);
    await expect(claim(carlsPage)).toBeVisible();
  });
  const [carls, noras] = await test.step('Both press Claim task at one moment', async () => {
    // Both presses leave their browsers at once and are held at the edge; Carl's goes on first
    // and Nora's right after, so the chapter's store meets them in that order, as a network
    // would deliver two presses of one moment. That the store takes the first of two that reach
    // it in one instant is held by a Worker test (apps/worker/src/api/tasks.test.ts).
    const [hers, his] = [held(page), held(carlsPage)];
    await Promise.all([claim(page).click(), claim(carlsPage).click(), hers.arrived, his.arrived]);
    await his.letGo();
    const carlsAnswer = await his.answer;
    await hers.letGo();
    const norasAnswer = await hers.answer;
    return [carlsAnswer, norasAnswer];
  });
  expect([carls.status(), noras.status()].sort()).toEqual([200, 409]);
  expect(await noras.json()).toEqual({ refused: 'gone' });
  await test.step('Nora, a moment too late, is told it has gone', async () => {
    await expect(closeUp(refusal(page))).toHaveText(
      'It has gone. Somebody claimed it a moment ago.',
    );
    await expect(claim(page)).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('And her page says who holds it now', async () => {
    await expect(await seen(standing(page))).toContainText(`Held by ${names.carl}.`);
    // The button she pressed is gone: the keyboard is on the line that says who holds it.
    await expect(page.locator(':focus')).toContainText(`Held by ${names.carl}.`);
  });
  await test.step('Carl’s page says the task is his', async () => {
    // On his own browser, which is not filmed; then the same page as Carl, for the film.
    await expect(standing(carlsPage)).toContainText('You hold this task.');
    await expect(claim(carlsPage)).toHaveCount(0);
    await gamma.signInAs('carl');
    await openTask(page, gamma.slug, id, meetup);
    await expect(closeUp(standing(page))).toContainText('You hold this task.');
  });
  await test.step('Exactly one of them holds it: In progress counts one', async () => {
    await openBoard(page, gamma.slug);
    await expect(closeUp(heading(page, 'In progress'))).toHaveText('In progress 1');
    await expect(heading(page, 'Open')).toHaveText('Open 2');
  });
  await test.step('The card under In progress says who: Carl', async () => {
    await expect(await seen(rowOf(page, 'In progress', meetup))).toContainText(names.carl);
  });
  // Let the post-claim reads finish before Playwright switches off request interception.
  await Promise.all([page.unroute(`**${claimAt}`), carlsPage.unroute(`**${claimAt}`)]);
  await carlsBrowser.close();
});

test('The task page hears when somebody else claims the task, and a member who holds nothing is told so on Home', async ({
  page,
  playwright,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const id = await idOf(gamma, partners);
  await gamma.signInAs('carl');
  const carl = await playwright.request.newContext({
    baseURL: test.info().project.use.baseURL ?? '',
    storageState: { cookies: await page.context().cookies(), origins: [] },
    extraHTTPHeaders: ownPage(),
  });
  await gamma.signInAs('nora');

  await page.setViewportSize(desktop);
  await page.goto(`/${gamma.slug}/home`);
  await expect(page.getByRole('heading', { level: 2, name: 'Notifications' })).toBeVisible();
  await expect(
    page.getByText(
      'Event reminders, task updates, cheers and comments on your work will appear here.',
    ),
  ).toBeVisible();
  await expectNoAccessibilityViolations(page);

  await openTask(page, gamma.slug, id, partners);
  await expect(claim(page)).toBeVisible();
  expect((await carl.post(`${gamma.at}/tasks/${id}/claim`)).status()).toBe(200);
  // Within a few seconds, with nothing reloaded: the store told the tab.
  await expect(standing(page)).toContainText(`Held by ${names.carl}.`, { timeout: 5000 });
  await expect(claim(page)).toHaveCount(0);
  await carl.dispose();
});

test('A lead takes a held task back or gives it to somebody else, with a reason, and the former holder is told (answer A36)', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const id = await idOf(gamma, meetup);
  await gamma.signInAs('nora');
  await claimed(gamma, id);
  await gamma.signInAs('greta');
  const reason = page.getByLabel('Why you take it back', { exact: true });
  const toldOn = (home: Page, words: string) =>
    home
      .getByRole('list', { name: 'Notifications' })
      .getByRole('listitem')
      .filter({ hasText: words });

  await test.step('Greta, a lead, opens a task Nora holds: she can take it back, or give it on', async () => {
    await page.setViewportSize(desktop);
    await openTask(page, gamma.slug, id, meetup);
    await expect(standing(page)).toContainText(`Held by ${names.nora}.`);
    await expect(closeUp(reason)).toBeVisible();
    await expect(giveBack(page)).toBeVisible();
    await expect(assignTo(page)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Assign without a reason: the page asks for one', async () => {
    await assignTo(page).selectOption({ label: names.carl });
    await page.getByRole('button', { name: 'Assign', exact: true }).click();
    await expect(closeUp(page.getByText('Say why, in a few words.'))).toBeVisible();
    await expect(reason).toBeFocused();
  });
  await test.step('With a reason, the task goes to Carl', async () => {
    await reason.fill('Nora is away this week.');
    await page.getByRole('button', { name: 'Assign', exact: true }).click();
    await expect(page.getByText(`Assigned to ${names.carl}.`)).toBeVisible();
    await expect(await seen(standing(page))).toContainText(`Held by ${names.carl}.`);
    await caption(page, 'Given on: the task says that Carl holds it', 'bottom');
  });
  await test.step('Nora is told on Home to whom it went', async () => {
    await gamma.signInAs('nora');
    await page.goto(`/${gamma.slug}/home`);
    await expect(await seen(toldOn(page, `${names.greta} gave`))).toContainText(
      `${names.greta} gave “${meetup}” to ${names.carl}.`,
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Greta gives it back on Carl’s behalf, with a reason', async () => {
    await gamma.signInAs('greta');
    await openTask(page, gamma.slug, id, meetup);
    await reason.fill('Carl has three already.');
    await giveBack(page).click();
    await expect(page.getByText('Task given back.')).toBeVisible();
    await expect(await seen(standing(page))).toContainText(
      `Given back by ${names.greta}: “Carl has three already.”`,
    );
    await caption(page, 'Open again, with Greta’s reason under the title', 'bottom');
  });
  await test.step('Carl is told on Home that it was taken back', async () => {
    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/home`);
    await expect(await seen(toldOn(page, `${names.greta} took back`))).toContainText(
      `${names.greta} took back “${meetup}”. It is open again.`,
    );
  });
  await test.step('A member has none of this on a task somebody else holds', async () => {
    await claimed(gamma, id);
    await gamma.signInAs('nora');
    await openTask(page, gamma.slug, id, meetup);
    await expect(closeUp(standing(page))).toContainText(`Held by ${names.carl}.`);
    await expect(reason).toHaveCount(0);
    await expect(giveBack(page)).toHaveCount(0);
    await expect(assignTo(page)).toHaveCount(0);
  });
});

test('The keyboard is never left on nothing: when the control it is on leaves, it goes to the line that says who holds the task', async ({
  page,
  playwright,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const id = await idOf(gamma, partners);
  await gamma.signInAs('carl');
  const carl = await playwright.request.newContext({
    baseURL: test.info().project.use.baseURL ?? '',
    storageState: { cookies: await page.context().cookies(), origins: [] },
    extraHTTPHeaders: ownPage(),
  });
  await gamma.signInAs('nora');
  await page.setViewportSize(desktop);
  await openTask(page, gamma.slug, id, partners);
  await claim(page).focus();
  await expect(claim(page)).toBeFocused();
  expect((await carl.post(`${gamma.at}/tasks/${id}/claim`)).status()).toBe(200);
  await expect(claim(page)).toHaveCount(0, { timeout: 5000 });
  await expect(page.locator(':focus')).toContainText(`Held by ${names.carl}.`);
  await carl.dispose();
});

test('A long holder’s name is read whole on the task’s page and cut on one line of a board card', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const id = await idOf(gamma, welcomePost);
  const longName = 'Nora Example-Christiansen of the Very Long Names';
  await gamma.signInAs('nora');
  await gamma.send('PUT', `${gamma.at}/me`, {
    ...{ line: '', work: '', skills: [], wants: [], timeZone: null, showEmail: false },
    name: longName,
  });
  await claimed(gamma, id);
  // Greta reads it: to Nora herself the page says "You hold this task."
  await gamma.signInAs('greta');
  const line = (where: Locator) => where.getByText(longName, { exact: false });
  const shape = (words: Locator) =>
    words.evaluate((drawn) => ({
      lines: Math.round(
        drawn.getBoundingClientRect().height / parseFloat(getComputedStyle(drawn).lineHeight),
      ),
      cut:
        drawn.scrollWidth > drawn.clientWidth &&
        getComputedStyle(drawn).textOverflow === 'ellipsis',
    }));

  await page.setViewportSize(narrowest);
  await openTask(page, gamma.slug, id, welcomePost);
  const onPage = line(standing(page));
  await expect(onPage).toHaveText(`Held by ${longName}.`);
  const wrapped = await shape(onPage);
  expect(wrapped.lines).toBeGreaterThan(1);
  expect(wrapped.cut).toBe(false);
  expect(await misfits(page)).toEqual([]);

  await openBoard(page, gamma.slug);
  const onCard = line(rowOf(page, 'In progress', welcomePost));
  expect(await shape(onCard)).toEqual({ lines: 1, cut: true });
});
