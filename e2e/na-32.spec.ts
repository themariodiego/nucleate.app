import { expect, type Locator, type Page } from '@playwright/test';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { gammaWith, names, startingTasks } from './support/gamma';
import { misfits } from './support/measure';

const onPhone = { width: phone.viewport.width, height: phone.viewport.height };
const narrowest = { width: 320, height: 568 };
const desktop = { width: 1280, height: 720 };
const [welcomePost = '', meetup = ''] = startingTasks;
const clear = { why: 'It matters.', done: 'It is done.' };
const note = 'Booked the hall and sent the invitation to the list.';
const noteAgain = 'Booked the hall, sent the invitation, and added the photos.';
const links = ['https://example.com/meetup-plan', 'https://example.com/photos/meetup'];
const comment = 'Add the photos from the evening, and say how many came.';
const locked = 'You can change what you sent only if it is sent back.';
/** The meetup is a large task: what it earns, as every chapter starts. */
const meetupXp = 50;
const approveMeans = `Approving marks it done and gives ${names.nora} ${meetupXp} XP. This cannot be undone.`;

type Column = 'Open' | 'In progress' | 'In review' | 'Done';
/** A column's heading on a computer, which carries its count: "In review 2". */
const heading = (page: Page, column: Column) =>
  page.getByRole('heading', { level: 2, name: new RegExp(`^${column} \\d+( of \\d+)?$`) });
/** A column of the board on a computer, with its rows. */
const column = (page: Page, name: Column) =>
  page.getByRole('region', { name: new RegExp(`^${name} \\d+( of \\d+)?$`) });
/** A task's row in a column of the board on a computer. */
const rowOf = (page: Page, name: Column, task: string) =>
  column(page, name)
    .getByRole('listitem')
    .filter({ has: page.getByRole('link', { name: task }) });
const title = (page: Page, words: string) => page.getByRole('heading', { level: 1, name: words });
const approve = (page: Page) => page.getByRole('button', { name: 'Approve' });
const askForChanges = (page: Page) => page.getByRole('button', { name: 'Ask for changes' });
const changesField = (page: Page) => page.getByLabel('What to change', { exact: true });
const noteField = (page: Page) => page.getByLabel('What you did', { exact: true });
const linksField = (page: Page) => page.getByLabel('Links to your work', { exact: true });
const sendForReview = (page: Page) => page.getByRole('button', { name: 'Send for review' });
/** Where the task stands, on its own page: who holds it, who sent or finished it, who reviews it. */
const standing = (page: Page) => page.getByRole('group', { name: 'About this task' });
/** The line of the task's standing that says these words, with its avatar. */
const lineOf = (page: Page, words: string) => standing(page).getByText(words).locator('..');
/** The comment a reviewer sent the task back with, at the top of the task's page. */
const changesAsked = (page: Page) =>
  page.getByRole('region', { name: `Changes asked by ${names.greta}` });
/** The rows of what the member was told, on Home. */
const notifications = (page: Page) =>
  page.getByRole('list', { name: 'Notifications' }).getByRole('listitem');
/** The rows of the feed on Home: who finished what, for how much XP. */
const feed = (page: Page) =>
  page
    .getByRole('list', { name: 'Feed' })
    .getByRole('listitem')
    .filter({ has: page.locator('a[href*="/task/"]') });
/** The member's own awards on Home, each XP with what earned it. */
const yourXp = (page: Page) => page.getByRole('list', { name: 'Your XP' }).getByRole('listitem');

/**
 * Holds that the reviewer's comment stands at the top of the task, before "Why it matters", and
 * is set apart as "What done looks like" is: on the same tint.
 */
async function atTheTopAndApart(page: Page) {
  const [comment, why, done] = await Promise.all(
    [
      changesAsked(page),
      page.getByRole('region', { name: 'Why it matters' }),
      page.getByRole('region', { name: 'What done looks like' }),
    ].map((part) => part.boundingBox()),
  );
  expect(comment?.y, 'The comment stands above "Why it matters"').toBeLessThan(why?.y ?? 0);
  const tintOf = (part: Locator) =>
    part.evaluate((drawn) => getComputedStyle(drawn).backgroundColor);
  expect(await tintOf(changesAsked(page))).toBe(
    await tintOf(page.getByRole('region', { name: 'What done looks like' })),
  );
  expect(done).not.toBeNull();
}

/** The pages whose clock the test has taken over: a page's clock is installed once, whatever the steps. */
const clocks = new WeakSet<Page>();

/**
 * Stops the page's clock, for a step that names a toast, which would otherwise leave after four
 * seconds. The clock is installed once for the page and paused a second ahead of the page's own
 * time, read from the page: a slow runner's page clock, after an earlier pause and resume, can
 * stand past the test runner's `Date.now()`, and a pause at a moment the page has passed is refused.
 */
async function stopClock(page: Page) {
  if (!clocks.has(page)) {
    await page.clock.install();
    clocks.add(page);
  }
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
}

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

/** Opens Home in a phone-sized window and waits until the member's cards are there. */
async function openHome(page: Page, slug: string) {
  await page.setViewportSize(onPhone);
  await page.goto(`/${slug}/home`);
  await expect(page.getByRole('heading', { level: 2, name: 'Feed' })).toBeVisible();
}

type Gamma = Awaited<ReturnType<typeof gammaWith>>;

/** The id of one of Gamma's tasks, by its title, as whoever is signed in is told it. */
async function idOf(gamma: Gamma, named: string) {
  const task = (await gamma.kept()).tasks.find(({ title: one }) => one === named);
  if (!task) throw new Error(`Gamma has no task “${named}”.`);
  return task.id;
}

/** Claims a task as whoever is signed in, as their page would. */
const claimed = (gamma: Gamma, id: string) => gamma.send('POST', `${gamma.at}/tasks/${id}/claim`);

/** Sends a task for review as whoever is signed in, as their page would. */
const submitted = (gamma: Gamma, id: string, said = note) =>
  gamma.send('POST', `${gamma.at}/tasks/${id}/submit`, { note: said, links });

/** Reviews a task without the page, as whoever is signed in, and answers the server's status. */
const reviewed = (gamma: Gamma, id: string, way: 'approve' | 'send-back', status: number) =>
  gamma.send(
    'POST',
    `${gamma.at}/tasks/${id}/${way}`,
    way === 'send-back' ? { comment } : {},
    status,
  );

/** The state of one of Gamma's tasks, as whoever is signed in is told it. */
const stateOf = async (gamma: Gamma, id: string) =>
  (await gamma.kept()).tasks.find((one) => one.id === id)?.state;

test('AC1: I see the work waiting for review, oldest first', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const [post, plan] = [await idOf(gamma, welcomePost), await idOf(gamma, meetup)];
  await claimed(gamma, post);
  await claimed(gamma, plan);
  // The meetup is sent first, though the welcome post was published before it.
  await submitted(gamma, plan);
  await submitted(gamma, post);
  await gamma.signInAs('greta');
  const inReview = column(page, 'In review');
  const titles = inReview.getByRole('listitem').getByRole('link');

  await test.step('Greta, a lead, opens the Board: two tasks wait in In review', async () => {
    await openBoard(page, gamma.slug);
    await expect(closeUp(heading(page, 'In review'))).toHaveText('In review 2');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The one sent first stands first: the meetup, though the welcome post was published before it', async () => {
    await expect(titles).toHaveText([meetup, welcomePost]);
    await expect(closeUp(heading(page, 'In review'))).toBeVisible();
    await expect(closeUp(titles.first())).toHaveText(meetup);
    await expect(rowOf(page, 'In review', meetup)).toContainText(`${names.greta} will review`);
  });
  await test.step('Then the welcome post, sent after it', async () => {
    await expect(closeUp(titles.nth(1))).toHaveText(welcomePost);
    await expect(column(page, 'Open').getByRole('listitem').getByRole('link')).toHaveText([
      startingTasks[2] ?? '',
    ]);
  });
  await test.step('On a phone the In review column keeps the order', async () => {
    await page.setViewportSize(onPhone);
    await page.goto(`/${gamma.slug}/board`);
    await page.getByRole('tab', { name: 'In review 2' }).click();
    const shown = page.getByRole('tabpanel').getByRole('listitem').getByRole('link');
    await expect(shown).toHaveText([meetup, welcomePost]);
    await expect(closeUp(page.getByRole('tabpanel').getByRole('listitem').first())).toContainText(
      meetup,
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('On Home she is told of each, the newest first', async () => {
    await openHome(page, gamma.slug);
    await expect(notifications(page)).toHaveText([
      new RegExp(`${names.nora} sent “${welcomePost}” for review\\.`),
      new RegExp(`${names.nora} sent “${meetup}” for review\\.`),
    ]);
    await expect(await seen(notifications(page).first())).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('On the narrowest phone the column reads the same, and nothing sticks out', async () => {
    await page.setViewportSize(narrowest);
    await page.goto(`/${gamma.slug}/board`);
    await page.getByRole('tab', { name: 'In review 2' }).click();
    const shown = page.getByRole('tabpanel').getByRole('listitem').getByRole('link');
    await expect(shown).toHaveText([meetup, welcomePost]);
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page);
    await caption(page, 'At 320 wide the column reads the same', 'bottom');
  });
});

test('AC2: I can approve, or ask for changes with a comment; I cannot review my own work', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  await gamma.signInAs('nora');
  const plan = await idOf(gamma, meetup);
  await claimed(gamma, plan);
  await submitted(gamma, plan);
  const noComment = page.getByText('Say what to change.');

  await test.step('Greta, its reviewer, opens the work Nora sent: Approve, and a field to ask for changes', async () => {
    await gamma.signInAs('greta');
    await page.setViewportSize(onPhone);
    await openTask(page, gamma.slug, plan, meetup);
    await expect(standing(page)).toContainText(`${names.nora} sent this for review.`);
    await expect(standing(page)).toContainText(`${names.greta} will review it.`);
    const review = page.getByRole('group', { name: 'Review' });
    await expect(await seen(review)).toContainText(approveMeans);
    await expect(approve(page)).toBeVisible();
    await expect(changesField(page)).toBeEditable();
    await expect(askForChanges(page)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Ask for changes with nothing typed: the field asks what to change, in words and not by colour alone', async () => {
    await askForChanges(page).click();
    await expect(await seen(noComment)).toBeVisible();
    await expect(changesField(page)).toBeFocused();
    expect(await stateOf(gamma, plan)).toBe('in review');
    await page.emulateMedia({ forcedColors: 'active' });
    await expect(noComment).toBeVisible();
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page, { underTheme: true });
    await page.emulateMedia({ forcedColors: null });
  });
  await test.step('Nora, who did the work, cannot review it: nothing to press, and the server refuses', async () => {
    await gamma.signInAs('nora');
    await openTask(page, gamma.slug, plan, meetup);
    await expect(await seen(page.getByText(locked))).toBeVisible();
    await expect(approve(page)).toHaveCount(0);
    await expect(askForChanges(page)).toHaveCount(0);
    await reviewed(gamma, plan, 'approve', 403);
    await reviewed(gamma, plan, 'send-back', 403);
    expect(await stateOf(gamma, plan)).toBe('in review');
  });
  await test.step('Carl, a coordinator who is neither its reviewer nor a lead, cannot either', async () => {
    await gamma.signInAs('carl');
    await openTask(page, gamma.slug, plan, meetup);
    await expect(closeUp(lineOf(page, `${names.greta} will review it.`))).toBeVisible();
    await expect(approve(page)).toHaveCount(0);
    await expect(askForChanges(page)).toHaveCount(0);
    await reviewed(gamma, plan, 'approve', 403);
    await reviewed(gamma, plan, 'send-back', 403);
  });
  await test.step('Greta sends her own task for review: another lead would review it, and she cannot approve it herself', async () => {
    await gamma.signInAs('greta');
    const hers = await gamma.task({ title: 'Book the hall', ...clear, state: 'open' });
    await claimed(gamma, hers.id);
    await submitted(gamma, hers.id);
    await openTask(page, gamma.slug, hers.id, hers.title);
    await expect(closeUp(standing(page).getByText('Another lead will review it.'))).toBeVisible();
    await expect(approve(page)).toHaveCount(0);
    await expect(askForChanges(page)).toHaveCount(0);
    await reviewed(gamma, hers.id, 'approve', 403);
    await reviewed(gamma, hers.id, 'send-back', 403);
    expect(await stateOf(gamma, hers.id)).toBe('in review');
  });
  await test.step('On a computer and the narrowest phone the review controls read the same, and nothing sticks out', async () => {
    for (const size of [desktop, narrowest]) {
      await page.setViewportSize(size);
      await openTask(page, gamma.slug, plan, meetup);
      await expect(page.getByRole('group', { name: 'Review' })).toContainText(approveMeans);
      await expect(approve(page)).toBeVisible();
      await expect(changesField(page)).toBeEditable();
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 1280 and 320 wide the review controls read the same', 'bottom');
  });
});

test('AC3: when I approve, the task moves to Done, the member receives its XP and the result appears in the feed', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const plan = await idOf(gamma, meetup);
  await claimed(gamma, plan);
  await submitted(gamma, plan);
  await gamma.signInAs('greta');
  const finished = `${names.nora} finished this task.`;
  const approved = `Approved by ${names.greta}. ${meetupXp} XP earned.`;

  await test.step('Greta opens the work Nora sent: a large task, 50 XP once it is done', async () => {
    await page.setViewportSize(onPhone);
    await openTask(page, gamma.slug, plan, meetup);
    await expect(closeUp(page.getByRole('group', { name: 'Review' }))).toContainText(approveMeans);
  });
  // The toast leaves after four seconds: the page's clock stops for the two steps that show it.
  await stopClock(page);
  await test.step('Approve: the page says so', async () => {
    await approve(page).click();
    await expect(closeUp(page.getByText('Approved. It is done.'))).toBeVisible();
    await expect(approve(page)).toHaveCount(0);
  });
  await test.step('The buttons she pressed are gone: the keyboard is on the line that says who finished it', async () => {
    await expect(closeUp(page.locator(':focus'))).toContainText(finished);
  });
  await page.clock.resume();
  await test.step('The task says who approved it, and that Nora earned its 50 XP', async () => {
    await expect(await seen(lineOf(page, approved))).toBeVisible();
    await expect(standing(page)).toContainText(finished);
    await expect(askForChanges(page)).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
    await caption(page, 'Done: approved by Greta, 50 XP to Nora', 'bottom');
  });
  await test.step('The work that was reviewed stays on the done task: the note and the proof', async () => {
    await expect(await seen(page.getByRole('region', { name: 'What was done' }))).toContainText(
      note,
    );
    await expect(page.getByRole('list', { name: 'Proof' }).getByRole('link')).toHaveText(links);
  });
  await test.step('Asked again without the page, the server refuses: it is done', async () => {
    await reviewed(gamma, plan, 'approve', 409);
    await reviewed(gamma, plan, 'send-back', 409);
    expect(await stateOf(gamma, plan)).toBe('done');
    await caption(page, 'Asked without the page: the server answers 409 and changes nothing');
  });
  await test.step('On Board it stands under Done, with Nora’s name', async () => {
    await openBoard(page, gamma.slug);
    await expect(closeUp(heading(page, 'Done'))).toHaveText('Done 1');
    await expect(closeUp(rowOf(page, 'Done', meetup))).toContainText(names.nora);
    await expect(heading(page, 'In review')).toHaveText('In review 0');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Nora is told on Home that her work was approved', async () => {
    await gamma.signInAs('nora');
    await openHome(page, gamma.slug);
    const told = notifications(page).filter({ hasText: 'approved' });
    await expect(await seen(told)).toContainText(
      `${names.greta} approved “${meetup}”. It is done.`,
    );
  });
  await test.step('Her XP so far, with what earned it', async () => {
    const card = page.getByRole('heading', { level: 2, name: 'Feed' }).locator('..');
    await expect(card).toContainText(`You have ${meetupXp} XP.`);
    await expect(await seen(yourXp(page))).toHaveText([
      new RegExp(`${meetupXp} XP for finishing “${meetup}”\\.`),
    ]);
  });
  await test.step('The feed lists what she finished, for how much XP', async () => {
    await expect(await seen(feed(page))).toHaveText([
      new RegExp(`${names.nora} finished “${meetup}”\\. ${meetupXp} XP\\.`),
    ]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Greta’s Home has the same entry, and her 5 XP for a review within 48 hours, said so', async () => {
    await gamma.signInAs('greta');
    await openHome(page, gamma.slug);
    const card = page.getByRole('heading', { level: 2, name: 'Feed' }).locator('..');
    await expect(card).toContainText('You have 5 XP.');
    await expect(await seen(yourXp(page))).toHaveText([
      new RegExp(`5 XP for a fast review of “${meetup}”\\.`),
    ]);
    await expect(feed(page)).toHaveText([
      new RegExp(`${names.nora} finished “${meetup}”\\. ${meetupXp} XP\\.`),
    ]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('On a computer and the narrowest phone the done task reads the same, and nothing sticks out', async () => {
    for (const size of [desktop, narrowest]) {
      await page.setViewportSize(size);
      await openTask(page, gamma.slug, plan, meetup);
      await expect(standing(page)).toContainText(approved);
      await expect(page.getByRole('region', { name: 'What was done' })).toContainText(note);
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 1280 and 320 wide the done task reads the same', 'bottom');
  });
});

test('AC4: when I ask for changes, the task goes back to In progress with my comment at the top', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const plan = await idOf(gamma, meetup);
  await claimed(gamma, plan);
  await submitted(gamma, plan);
  await gamma.signInAs('greta');

  await test.step('Greta says what to change', async () => {
    await page.setViewportSize(onPhone);
    await openTask(page, gamma.slug, plan, meetup);
    await changesField(page).fill(comment);
    await expect(await seen(changesField(page))).toHaveValue(comment);
  });
  await stopClock(page);
  await test.step('Ask for changes: the page says so', async () => {
    await askForChanges(page).click();
    await expect(closeUp(page.getByText('Sent back for changes.'))).toBeVisible();
    await expect(askForChanges(page)).toHaveCount(0);
  });
  await page.clock.resume();
  await test.step('The task is in progress again, still Nora’s, with Greta’s comment at the top, set apart', async () => {
    await expect(await seen(changesAsked(page))).toContainText(comment);
    await atTheTopAndApart(page);
    await expect(standing(page)).toContainText(`Held by ${names.nora}.`);
    expect(await stateOf(gamma, plan)).toBe('in progress');
    // The review controls are gone: the keyboard is on the first control that stands in their
    // place, a lead's way with a task somebody else holds.
    await expect(page.getByRole('button', { name: 'Give back' })).toBeFocused();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('On Board it stands under In progress again', async () => {
    await openBoard(page, gamma.slug);
    await expect(closeUp(heading(page, 'In progress'))).toHaveText('In progress 1');
    await expect(closeUp(rowOf(page, 'In progress', meetup))).toContainText(names.nora);
    await expect(heading(page, 'In review')).toHaveText('In review 0');
  });
  await test.step('Nora is told on Home that changes were asked', async () => {
    await gamma.signInAs('nora');
    await openHome(page, gamma.slug);
    const told = notifications(page).filter({ hasText: 'asked for changes' });
    await expect(await seen(told)).toContainText(
      `${names.greta} asked for changes to “${meetup}”.`,
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Nora opens the task: the comment at the top, and the form to hand her work in again', async () => {
    await openTask(page, gamma.slug, plan, meetup);
    await expect(closeUp(changesAsked(page))).toContainText(comment);
    await atTheTopAndApart(page);
    await expect(standing(page)).toContainText('You hold this task.');
    await expect(noteField(page)).toBeEditable();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She hands it in again, with a new note', async () => {
    await noteField(page).fill(noteAgain);
    await linksField(page).fill(links.join('\n'));
    await stopClock(page);
    await sendForReview(page).click();
    await expect(closeUp(page.getByText('Sent for review.'))).toBeVisible();
    await page.clock.resume();
  });
  await test.step('The newest submission is what the task shows, and the comment has left the top', async () => {
    await expect(await seen(page.getByRole('region', { name: 'What was done' }))).toContainText(
      noteAgain,
    );
    await expect(changesAsked(page)).toHaveCount(0);
    await expect(standing(page)).toContainText('You sent this for review.');
    expect(await stateOf(gamma, plan)).toBe('in review');
  });
  await test.step('Greta earned 5 XP for a review within 48 hours, said so; no approved task is in the feed', async () => {
    await gamma.signInAs('greta');
    await openHome(page, gamma.slug);
    const card = page.getByRole('heading', { level: 2, name: 'Feed' }).locator('..');
    await expect(card).toContainText('You have 5 XP.');
    await expect(await seen(yourXp(page))).toHaveText([
      new RegExp(`5 XP for a fast review of “${meetup}”\\.`),
    ]);
    await expect(card.getByRole('list', { name: 'Feed' })).toBeVisible();
    await expect(feed(page)).toHaveCount(0);
  });
  await test.step('On a computer and the narrowest phone the comment reads the same at the top, and nothing sticks out', async () => {
    await gamma.signInAs('nora');
    await reviewed(gamma, plan, 'send-back', 403);
    await gamma.signInAs('greta');
    await reviewed(gamma, plan, 'send-back', 200);
    for (const size of [desktop, narrowest]) {
      await page.setViewportSize(size);
      await openTask(page, gamma.slug, plan, meetup);
      await expect(changesAsked(page)).toContainText(comment);
      await atTheTopAndApart(page);
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 1280 and 320 wide the comment stands at the top the same', 'bottom');
  });
});
