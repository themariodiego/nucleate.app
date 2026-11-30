import { teamsSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { gammaWith, names, startingTasks } from './support/gamma';
import { linesOf, misfits } from './support/measure';

const onPhone = { width: phone.viewport.width, height: phone.viewport.height };
const narrowest = { width: 320, height: 568 };
const desktop = { width: 1280, height: 720 };
const [welcomePost = '', meetup = '', partners = ''] = startingTasks;
const clear = { why: 'It matters.', done: 'It is done.' };
const note = 'Drafted the post with the three newest members, and sent it to the list.';
const links = ['https://example.com/welcome-post', 'https://example.com/photos/welcome'];
const locked = 'You can change what you sent only if it is sent back.';

type Column = 'Open' | 'In progress' | 'In review';
/** A column's heading on a computer, which carries its count: "In review 1". */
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
const sendForReview = (page: Page) => page.getByRole('button', { name: 'Send for review' });
const noteField = (page: Page) => page.getByLabel('What you did', { exact: true });
const linksField = (page: Page) => page.getByLabel('Links to your work', { exact: true });
/** Where the task stands, on its own page: who holds it, who sent it for review, who will review it. */
const standing = (page: Page) => page.getByRole('group', { name: 'About this task' });
/** What the page says when a press on it was refused. */
const refusal = (page: Page) => page.getByRole('alert');

/** Whether any run of a link's letters between its marks was broken over two lines. */
const brokenInsideAWord = (link: Locator) =>
  link.evaluate((drawn) => {
    const range = document.createRange();
    return [...drawn.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .some((node) => {
        range.selectNodeContents(node);
        return range.getClientRects().length > 1;
      });
  });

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

type Gamma = Awaited<ReturnType<typeof gammaWith>>;

/** The id of one of Gamma's tasks, by its title, as whoever is signed in is told it. */
async function idOf(gamma: Gamma, named: string) {
  const task = (await gamma.kept()).tasks.find(({ title: one }) => one === named);
  if (!task) throw new Error(`Gamma has no task “${named}”.`);
  return task.id;
}

/** Claims a task as whoever is signed in, as their page would. */
const claimed = (gamma: Gamma, id: string, status = 200) =>
  gamma.send('POST', `${gamma.at}/tasks/${id}/claim`, {}, status);

/** Sends a task for review as whoever is signed in, as their page would. */
const submitted = (gamma: Gamma, id: string, status = 200) =>
  gamma.send('POST', `${gamma.at}/tasks/${id}/submit`, { note, links }, status);

/**
 * Makes `who` the team coordinator of Gamma's one team, Events, as Greta, who is signed in: on
 * the team first, then named. Answers the team's id.
 */
async function eventsCoordinatedBy(gamma: Gamma, who: keyof typeof names) {
  const teams = teamsSchema.parse(await (await gamma.send('GET', `${gamma.at}/teams`)).json());
  const events = teams.teams.find(({ name }) => name === 'Events');
  const member = teams.people.find(({ name }) => name === names[who]);
  if (!events || !member) throw new Error('Gamma has no Events team, or the member is not shown.');
  await gamma.send('POST', `${gamma.at}/teams/${events.id}/members`, { members: [member.id] });
  await gamma.send('PUT', `${gamma.at}/teams/${events.id}/coordinator`, { member: member.id });
  return events.id;
}

/** The line of the task's standing that says these words: who holds or sent it, or who will review it, with their avatar. */
const lineOf = (page: Page, words: string) => standing(page).getByText(words).locator('..');

test('AC1: I submit a task I hold with a note on what I did and at least one link as proof', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const id = await idOf(gamma, welcomePost);
  await claimed(gamma, id);
  const noNote = page.getByText('Say what you did.');
  const noLinks = page.getByText('Add at least one https link as proof.');
  const badLink = page.getByText('Every link must be a web address that starts with https://.');

  // The task's page is read in a reading column, 720 wide on a computer: its blocks of text are
  // wider than a close-up, so the page is filmed in a phone-sized window, where a close-up shows
  // the whole width; the Board, whose columns need a computer, at desktop size.
  await test.step('Nora holds a task: under it, the form to hand her work in', async () => {
    await page.setViewportSize(onPhone);
    await openTask(page, gamma.slug, id, welcomePost);
    await expect(standing(page)).toContainText('You hold this task.');
    await expect(
      await seen(page.getByRole('heading', { name: 'Hand in your work' })),
    ).toBeVisible();
    await expect(noteField(page)).toBeEditable();
    await expect(linksField(page)).toBeEditable();
    await expect(sendForReview(page)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Send for review with nothing: the form asks what she did', async () => {
    await sendForReview(page).click();
    await expect(await seen(noNote)).toBeVisible();
    await expect(noteField(page)).toBeFocused();
    expect((await gamma.kept()).tasks.find((one) => one.id === id)?.state).toBe('in progress');
  });
  await test.step('With a note alone: at least one link is needed as proof', async () => {
    await noteField(page).fill(note);
    await expect(noNote).toHaveCount(0);
    await sendForReview(page).click();
    await expect(await seen(noLinks)).toBeVisible();
    await expect(linksField(page)).toBeFocused();
  });
  await test.step('A link that is not https is refused, in words and not by colour alone', async () => {
    await linksField(page).fill('http://example.com/welcome-post');
    await sendForReview(page).click();
    await expect(await seen(badLink)).toBeVisible();
    await page.emulateMedia({ forcedColors: 'active' });
    await expect(badLink).toBeVisible();
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page, { underTheme: true });
    await page.emulateMedia({ forcedColors: null });
  });
  await test.step('Two links, one per line', async () => {
    await linksField(page).fill(links.join('\n'));
    await expect(await seen(linksField(page))).toHaveValue(links.join('\n'));
  });
  // The toast leaves after four seconds: the page's clock stops for the two steps that show it.
  await page.clock.install();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await test.step('Send for review: the page says so', async () => {
    await sendForReview(page).click();
    await expect(closeUp(page.getByText('Sent for review.'))).toBeVisible();
    await expect(sendForReview(page)).toHaveCount(0);
  });
  await test.step('The button she pressed is gone: the keyboard is on the sentence that says what follows', async () => {
    await expect(closeUp(page.locator(':focus'))).toHaveText(locked);
  });
  await page.clock.resume();
  await test.step('Her page says she sent it for review', async () => {
    await expect(await seen(lineOf(page, 'You sent this for review.'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
    // The line stands at the top of the page: the caption goes along the bottom.
    await caption(page, 'Sent: the task says that Nora sent it for review', 'bottom');
  });
  await test.step('The note is kept with the task', async () => {
    const whatWasDone = page.getByRole('region', { name: 'What was done' });
    await expect(await seen(whatWasDone)).toContainText(note);
  });
  await test.step('And the links, each the address it was given, opening apart from the app', async () => {
    const proof = page.getByRole('list', { name: 'Proof' });
    await expect(await seen(proof)).toBeVisible();
    const shown = proof.getByRole('link');
    await expect(shown).toHaveText(links);
    for (const [at, address] of links.entries()) {
      await expect(shown.nth(at)).toHaveAttribute('href', address);
      await expect(shown.nth(at)).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(shown.nth(at)).toHaveAttribute('target', '_blank');
    }
  });
  await test.step('On Board it stands under In review, with her name', async () => {
    await openBoard(page, gamma.slug);
    await expect(await seen(rowOf(page, 'In review', welcomePost))).toContainText(names.nora);
    await expect(heading(page, 'In review')).toHaveText('In review 1');
    await expect(heading(page, 'In progress')).toHaveText('In progress 0');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('On a computer and the narrowest phone the task reads the same, and nothing sticks out', async () => {
    for (const size of [desktop, narrowest]) {
      await page.setViewportSize(size);
      await openTask(page, gamma.slug, id, welcomePost);
      await expect(standing(page)).toContainText('You sent this for review.');
      const shown = page.getByRole('list', { name: 'Proof' }).getByRole('link');
      await expect(shown).toHaveText(links);
      // A link too long for the line breaks at its own marks, a slash or a dot, never inside a word.
      expect(await brokenInsideAWord(shown.nth(1))).toBe(false);
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    // At 320 the second link takes two lines, broken at a slash.
    expect(
      await linesOf(page.getByRole('list', { name: 'Proof' }).getByRole('link').nth(1)),
    ).toHaveLength(2);
    // On a phone the logotype heads the screen: the caption goes along the bottom.
    await caption(page, 'At 1280 and 320 wide the task reads the same', 'bottom');
  });
});

test('AC2: after I submit, the task is In review and I can no longer change the submission unless it is sent back', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const posters = await gamma.task({
    title: 'Print posters for the talk',
    ...clear,
    state: 'open',
  });
  await gamma.signInAs('nora');
  const id = await idOf(gamma, meetup);
  await claimed(gamma, id);
  await submitted(gamma, id);

  await test.step('Nora opens the task she sent for review', async () => {
    await page.setViewportSize(onPhone);
    await openTask(page, gamma.slug, id, meetup);
    await expect(closeUp(lineOf(page, 'You sent this for review.'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The submission is locked: nothing to type into, and the page says why', async () => {
    await expect(await seen(page.getByText(locked))).toBeVisible();
    await expect(noteField(page)).toHaveCount(0);
    await expect(linksField(page)).toHaveCount(0);
    await expect(sendForReview(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Give back' })).toHaveCount(0);
  });
  await test.step('Asked without the page, the server refuses a second submission too', async () => {
    const again = await submitted(gamma, id, 409);
    expect(await again.json()).toEqual({ refused: 'moved' });
    const back = await gamma.send(
      'POST',
      `${gamma.at}/tasks/${id}/give-back`,
      { reason: 'Changed my mind.' },
      409,
    );
    expect(await back.json()).toEqual({ refused: 'moved' });
    await caption(page, 'Asked without the page: the server answers 409 and changes nothing');
  });
  await test.step('On Board it stands under In review', async () => {
    await openBoard(page, gamma.slug);
    await expect(closeUp(heading(page, 'In review'))).toHaveText('In review 1');
    await expect(heading(page, 'In progress')).toHaveText('In progress 0');
  });
  await test.step('With her name on the card', async () => {
    await expect(await seen(rowOf(page, 'In review', meetup))).toContainText(names.nora);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('A task in review is still hers: it counts toward the three she may hold', async () => {
    await claimed(gamma, await idOf(gamma, welcomePost));
    await claimed(gamma, await idOf(gamma, partners));
    await page.setViewportSize(onPhone);
    await openTask(page, gamma.slug, posters.id, posters.title);
    await claim(page).click();
    await expect(await seen(refusal(page))).toHaveText(
      'You hold three tasks already. Give one back to claim this one.',
    );
  });
  await test.step('Greta, a lead, reads the submission and changes nothing of it either', async () => {
    await gamma.signInAs('greta');
    await openTask(page, gamma.slug, id, meetup);
    await expect(standing(page)).toContainText(`${names.nora} sent this for review.`);
    await expect(await seen(page.getByRole('region', { name: 'What was done' }))).toContainText(
      note,
    );
    await expect(noteField(page)).toHaveCount(0);
    await expect(sendForReview(page)).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
});

test('AC3: I can see who will review it', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const events = await eventsCoordinatedBy(gamma, 'carl');
  const venue = await gamma.task({
    title: 'Set up the meetup venue',
    ...clear,
    teamId: events,
    state: 'open',
  });
  const badges = await gamma.task({
    title: 'Order the name badges',
    ...clear,
    teamId: events,
    state: 'open',
  });
  const noTeam = await idOf(gamma, welcomePost);

  await test.step('Nora holds an Events task: Carl, its team coordinator, will review it', async () => {
    await gamma.signInAs('nora');
    await claimed(gamma, venue.id);
    await page.setViewportSize(onPhone);
    await openTask(page, gamma.slug, venue.id, venue.title);
    await expect(closeUp(lineOf(page, `${names.carl} will review it.`))).toBeVisible();
    await expect(standing(page)).toContainText('You hold this task.');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('A task of no team, published by nobody: Greta, a lead, will review it', async () => {
    await claimed(gamma, noTeam);
    await openTask(page, gamma.slug, noTeam, welcomePost);
    await expect(closeUp(lineOf(page, `${names.greta} will review it.`))).toBeVisible();
  });
  await test.step('When the team coordinator does the work himself, whoever published it reviews it', async () => {
    await gamma.signInAs('carl');
    await claimed(gamma, badges.id);
    await openTask(page, gamma.slug, badges.id, badges.title);
    await expect(closeUp(lineOf(page, `${names.greta} will review it.`))).toBeVisible();
  });
  await test.step('Greta, the chapter’s one lead, holds a task she published: another lead will review it', async () => {
    await gamma.signInAs('greta');
    const hers = await gamma.task({ title: 'Book the hall', ...clear, state: 'open' });
    await claimed(gamma, hers.id);
    await openTask(page, gamma.slug, hers.id, hers.title);
    await expect(closeUp(standing(page).getByText('Another lead will review it.'))).toBeVisible();
  });
  await test.step('Nora sends her Events task for review', async () => {
    await gamma.signInAs('nora');
    await openTask(page, gamma.slug, venue.id, venue.title);
    await noteField(page).fill(note);
    await linksField(page).fill(links[0] ?? '');
    await page.clock.install();
    await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
    await sendForReview(page).click();
    await expect(closeUp(page.getByText('Sent for review.'))).toBeVisible();
    await page.clock.resume();
  });
  await test.step('The reviewer is still named beside what she sent', async () => {
    await expect(await seen(lineOf(page, `${names.carl} will review it.`))).toBeVisible();
    await expect(standing(page)).toContainText('You sent this for review.');
    await caption(page, 'Sent: Carl will review it', 'bottom');
  });
  await test.step('On Board the card under In review names her and her reviewer', async () => {
    await openBoard(page, gamma.slug);
    const row = await seen(rowOf(page, 'In review', venue.title));
    await expect(row).toContainText(names.nora);
    await expect(row).toContainText(`${names.carl} will review`);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Carl is told on Home that work waits for him', async () => {
    await gamma.signInAs('carl');
    await page.setViewportSize(onPhone);
    await page.goto(`/${gamma.slug}/home`);
    const told = page
      .getByRole('list', { name: 'Notifications' })
      .getByRole('listitem')
      .filter({ hasText: venue.title });
    await expect(await seen(told)).toContainText(`${names.nora} sent “${venue.title}” for review.`);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('On a computer and the narrowest phone the reviewer is read the same, and nothing sticks out', async () => {
    for (const size of [desktop, narrowest]) {
      await page.setViewportSize(size);
      await openTask(page, gamma.slug, venue.id, venue.title);
      await expect(standing(page)).toContainText(`${names.carl} will review it.`);
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 1280 and 320 wide the reviewer is named the same', 'bottom');
  });
});

test('What is typed into a task form is not lost without a word: leaving asks first, and the form has Cancel', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const field = (label: string) => page.getByLabel(label, { exact: true });
  const leave = page.getByRole('dialog', { name: 'Leave without saving?' });

  await page.setViewportSize(desktop);
  // The task form: Cancel with nothing typed goes straight back to Board, with the keyboard on
  // the Board's main content, as a publish leaves it.
  await page.goto(`/${gamma.slug}/task/new`);
  await expect(field('Title')).toBeEditable();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(`/${gamma.slug}/board`);
  await expect(page.getByRole('list', { name: 'Open tasks' })).toBeVisible();
  await expect(page.getByRole('main')).toBeFocused();

  // With something typed, leaving asks; Stay keeps the words, Leave lets them go.
  await page.goto(`/${gamma.slug}/task/new`);
  await field('Title').fill('Count the chairs');
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(leave).toBeVisible();
  await expect(leave.getByRole('button', { name: 'Stay' })).toBeFocused();
  // Stay stands last, at the bottom of the sheet: on a phone the sheet rises under the finger
  // that tapped a place on the bar, and a second tap lands on Stay and loses nothing.
  await expect(leave.getByRole('button')).toHaveText(['Leave', 'Stay']);
  await leave.getByRole('button', { name: 'Stay' }).click();
  await expect(leave).toHaveCount(0);
  await expect(page).toHaveURL(`/${gamma.slug}/task/new`);
  await expect(field('Title')).toHaveValue('Count the chairs');
  await expectNoAccessibilityViolations(page);
  // Any way out asks the same: a place on the rail.
  await page.getByRole('link', { name: 'Board' }).click();
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Leave' }).click();
  await expect(page).toHaveURL(`/${gamma.slug}/board`);
  await expect(page.getByRole('list', { name: 'Open tasks' })).toBeVisible();
  await expect(page.getByRole('main')).toBeFocused();
  expect((await gamma.kept()).tasks.map(({ title: one }) => one)).toEqual(startingTasks);

  // On a phone the sheet rises from the bottom, under the finger that tapped Board on the bar: a
  // second tap in the same place lands on the sheet's last button, Stay, and the words are kept.
  await page.setViewportSize(onPhone);
  await page.goto(`/${gamma.slug}/task/new`);
  await field('Title').fill('Count the chairs');
  const board = page.getByRole('link', { name: 'Board' });
  const tapped = await board.boundingBox();
  if (!tapped) throw new Error('Board is not on the bar.');
  const [x, y] = [tapped.x + tapped.width / 2, tapped.y + tapped.height / 2];
  await page.mouse.click(x, y);
  await expect(leave).toBeVisible();
  await page.mouse.click(x, y);
  await expect(leave).toHaveCount(0);
  await expect(page).toHaveURL(`/${gamma.slug}/task/new`);
  await expect(field('Title')).toHaveValue('Count the chairs');
  await page.setViewportSize(desktop);

  // The submission form on a task's page is guarded the same.
  await gamma.signInAs('nora');
  const id = await idOf(gamma, meetup);
  await claimed(gamma, id);
  await openTask(page, gamma.slug, id, meetup);
  await noteField(page).fill(note);
  await page.getByRole('link', { name: 'Board' }).click();
  await expect(leave).toBeVisible();
  await leave.getByRole('button', { name: 'Stay' }).click();
  await expect(noteField(page)).toHaveValue(note);
  // Sent, there is nothing to lose: the page is left without a word.
  await linksField(page).fill(links[0] ?? '');
  await sendForReview(page).click();
  await expect(standing(page)).toContainText('You sent this for review.');
  await page.getByRole('link', { name: 'Board' }).click();
  await expect(page).toHaveURL(`/${gamma.slug}/board`);
  await expect(leave).toHaveCount(0);
});

test('The task’s page is read in a reading column, and the form stays as wide as a form', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const id = await idOf(gamma, meetup);
  const widthOf = (thing: Locator) =>
    thing.evaluate((drawn) => drawn.getBoundingClientRect().width);
  await page.setViewportSize(desktop);
  await openTask(page, gamma.slug, id, meetup);
  // The reading column, 720 pixels: the card fills it.
  expect(await widthOf(page.getByRole('heading', { level: 1 }).locator('..').locator('..'))).toBe(
    720,
  );
  await page.goto(`/${gamma.slug}/task/new`);
  await expect(page.getByLabel('Title', { exact: true })).toBeEditable();
  expect(await widthOf(page.getByRole('heading', { level: 1 }).locator('..').locator('..'))).toBe(
    440,
  );
});
