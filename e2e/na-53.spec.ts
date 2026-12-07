import { expect, type Page } from '@playwright/test';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import {
  browserOf,
  button,
  done,
  minutesPass,
  openSession,
  started,
  stopClock,
  time,
  title,
} from './support/focus';
import { gammaWith } from './support/gamma';
import { misfits } from './support/measure';

const narrowest = { width: 320, height: 568 };
const sizes = [{ width: phone.viewport.width, height: phone.viewport.height }, narrowest];
type Gamma = Awaited<ReturnType<typeof gammaWith>>;

/** Who else in the chapter is in a session, on the Focus place. */
const working = (page: Page) => page.getByRole('list', { name: 'Working now' });
const rows = (page: Page) => working(page).getByRole('listitem');
const row = (page: Page, name: string) => rows(page).filter({ hasText: name });
const nobody = (page: Page) =>
  page.getByText('Members of your chapter who are in a session will appear here.');
/** The member's own choice, among their settings on their profile. */
const seenBy = (page: Page) => page.getByLabel('Who sees that you are in a session');

/**
 * Opens the Focus place, waits until it has asked who is working, and scrolls to the answer as a
 * person would: the card stands under the form, and its last row can be under a window's foot.
 */
async function openFocus(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/focus`);
  await expect(page.getByRole('heading', { level: 2, name: 'Working now' })).toBeVisible();
  await working(page).or(nobody(page)).scrollIntoViewIfNeeded();
}

async function openProfile(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/profile`);
  await seenBy(page).scrollIntoViewIfNeeded();
}

const mark = (page: Page) =>
  page.evaluate(() => {
    Object.assign(window, { openedOnce: true });
  });
const stillTheSamePage = (page: Page) =>
  page.evaluate(() => 'openedOnce' in window && performance.getEntriesByType('navigation').length);

test('AC1: I see who in my chapter is in a session and on what, updating live @phone', async ({
  page,
  playwright,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const carl = await browserOf(playwright.request, page, gamma, 'carl');
  const greta = await browserOf(playwright.request, page, gamma, 'greta');
  await gamma.signInAs('nora');

  await test.step('Nora opens Focus: nobody else in her chapter is in a session', async () => {
    await openFocus(page, gamma);
    await expect(closeUp(nobody(page))).toBeVisible();
    await expect(working(page)).toHaveCount(0);
    // Where she would start her own, she is told who will see what she says she works on.
    await expect(page.getByText('Your chapter sees this while you work.')).toBeVisible();
    await mark(page);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Carl starts a session in his own browser: Nora sees him and what he is on', async () => {
    await carl.start('Call the venue', 25);
    await expect(closeUp(row(page, 'Carl Example'))).toContainText('Call the venue');
    await expect(nobody(page)).toHaveCount(0);
  });
  await test.step('Greta starts one too: both are listed, each with what they work on', async () => {
    await greta.start('Write the newsletter', 50);
    await expect(row(page, 'Greta Example')).toContainText('Write the newsletter');
    await working(page).scrollIntoViewIfNeeded();
    await expect(closeUp(working(page))).toBeVisible();
    await expect(rows(page)).toHaveText([
      /Carl Example.*Call the venue/,
      /Greta Example.*Write the newsletter/,
    ]);
    // Who and on what, and nothing of anybody's time: no length, no count.
    await expect(working(page)).not.toContainText(/\d/);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('On a phone the list fits, and nothing sticks out', async () => {
    const window = page.viewportSize();
    for (const size of sizes) {
      await page.setViewportSize(size);
      await working(page).scrollIntoViewIfNeeded();
      await expect(rows(page)).toHaveCount(2);
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 390 and 320 wide the list reads the same', 'bottom');
    if (window) await page.setViewportSize(window);
  });
  await test.step('Carl pauses his session: he is no longer working now, and Greta is', async () => {
    await carl.pause();
    await expect(row(page, 'Carl Example')).toHaveCount(0);
    await expect(closeUp(working(page))).toContainText('Greta Example');
  });
  await test.step('Carl resumes: he is back in the list', async () => {
    await carl.resume();
    await expect(closeUp(row(page, 'Carl Example'))).toContainText('Call the venue');
  });
  await test.step('Greta’s 50 minutes run out: her time is up, and she leaves the list', async () => {
    await greta.minutesPass(50);
    await expect(row(page, 'Greta Example')).toHaveCount(0);
    await expect(closeUp(working(page))).toContainText('Carl Example');
  });
  await test.step('Carl ends his session: nobody is working, and Nora never reloaded the page', async () => {
    await carl.end();
    await expect(closeUp(nobody(page))).toBeVisible();
    expect(await stillTheSamePage(page)).toBe(1);
  });
  await carl.close();
  await greta.close();
});

test('AC2: I can hide myself from the list in my settings, and my hidden sessions still count for me @phone', async ({
  page,
  playwright,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const greta = await browserOf(playwright.request, page, gamma, 'greta');
  await greta.start('Write the newsletter', 50);
  const on = 'Draft the partner email';

  await test.step('Nora is 25 minutes into a session', async () => {
    await gamma.signInAs('nora');
    await started(gamma, { label: on, minutes: null });
    await minutesPass(page, gamma, 25);
    await openSession(page, gamma, on);
    await expect(closeUp(time(page))).toHaveText(/^25:\d\d$/);
  });
  await test.step('Carl opens Focus: he sees that Greta and Nora are working', async () => {
    await gamma.signInAs('carl');
    await openFocus(page, gamma);
    await expect(closeUp(working(page))).toBeVisible();
    await expect(rows(page)).toHaveText([
      /Greta Example.*Write the newsletter/,
      /Nora Example.*Draft the partner email/,
    ]);
  });
  await test.step('Nora opens her profile: who sees that she is in a session is hers to choose', async () => {
    await gamma.signInAs('nora');
    await openProfile(page, gamma);
    await expect(closeUp(seenBy(page))).toHaveValue('members');
    await expect(page.getByText('Your sessions are recorded for you either way.')).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She chooses “Only you” and saves her profile', async () => {
    await seenBy(page).selectOption({ label: 'Only you' });
    await stopClock(page);
    await button(page, 'Save changes').click();
    await expect(closeUp(page.getByText('Profile saved.'))).toBeVisible();
    await expect(seenBy(page)).toHaveValue('only-me');
  });
  await page.clock.resume();
  await test.step('Carl looks again: Greta is working, and Nora is nowhere in his list', async () => {
    await gamma.signInAs('carl');
    const sent = page.waitForResponse((answer) => answer.url().endsWith('/sessions/working'));
    await openFocus(page, gamma);
    await expect(closeUp(working(page))).toContainText('Greta Example');
    await expect(rows(page)).toHaveCount(1);
    await expect(page.getByText('Nora Example')).toHaveCount(0);
    // Not only on the page: what the server sent Carl says nothing of her or of her session.
    const said = await (await sent).text();
    expect(said).toContain('Greta Example');
    expect(said).not.toContain('Nora');
    expect(said).not.toContain(on);
  });
  await test.step('Nora’s hidden session still counts for her: it went on, 25 minutes so far', async () => {
    await gamma.signInAs('nora');
    await openSession(page, gamma, on);
    await expect(title(page, on)).toBeVisible();
    await expect(closeUp(time(page))).toHaveText(/^25:\d\d$/);
  });
  await test.step('She ends it with her line: the session is recorded', async () => {
    await button(page, 'End').click();
    await done(page).fill('Sent the email to three partners');
    await stopClock(page);
    await button(page, 'End session').click();
    await expect(closeUp(page.getByText('Session recorded.'))).toBeVisible();
  });
  await page.clock.resume();
  await test.step('Her choice is kept: her profile still says “Only you”', async () => {
    await openProfile(page, gamma);
    await expect(closeUp(seenBy(page))).toHaveValue('only-me');
  });
  await test.step('And where she starts her next session, she is told that only she sees it', async () => {
    await openFocus(page, gamma);
    await expect(closeUp(page.getByText('Only you see this while you work.'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await greta.close();
});

test('A form that says only I see my words starts nothing once that is no longer true @phone', async ({
  page,
  playwright,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const carl = await browserOf(playwright.request, page, gamma, 'carl');
  // Nora on another device, and on this page: the same person twice.
  const elsewhere = await browserOf(playwright.request, page, gamma, 'nora');
  const on = 'Draft the partner email';
  const field = page.getByLabel('What are you working on?');
  const startAgain = page.getByRole('alert').filter({ hasText: 'Who sees' });
  await elsewhere.show(false);

  await test.step('Nora is hidden, and her form says that only she sees what she works on', async () => {
    await page.goto(`/${gamma.slug}/focus`);
    await expect(closeUp(page.getByText('Only you see this while you work.'))).toBeVisible();
    await field.fill(on);
  });
  await test.step('On another device she chooses to be seen. Here she presses Start session: nothing starts', async () => {
    await elsewhere.show(true);
    const stood = await button(page, 'Start session').boundingBox();
    await button(page, 'Start session').click();
    await expect(closeUp(startAgain)).toHaveText(
      'Who sees what you are working on has changed. Read the line under the field, then start.',
    );
    // The line under the field says what is true now, her words are kept, and the button stands
    // where it stood.
    await expect(page.getByText('Your chapter sees this while you work.')).toBeVisible();
    await expect(field).toHaveValue(on);
    expect(await button(page, 'Start session').boundingBox()).toEqual(stood);
    await expectNoAccessibilityViolations(page);
    // Nobody was shown a session that began under the other sentence.
    expect(await carl.working()).toEqual([]);
  });
  await test.step('She has read it and starts: her session begins, and her chapter sees it', async () => {
    await button(page, 'Start session').click();
    await expect(closeUp(title(page, on))).toBeVisible();
    expect(await carl.working()).toEqual([`Nora Example: ${on}`]);
  });
  await carl.close();
  await elsewhere.close();
});

test('One gesture on Start session under a sentence that is no longer true starts nothing: the rest of a double click or a held Enter presses nothing @phone', async ({
  page,
  playwright,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const carl = await browserOf(playwright.request, page, gamma, 'carl');
  const elsewhere = await browserOf(playwright.request, page, gamma, 'nora');
  const on = 'Draft the partner email';
  const field = page.getByLabel('What are you working on?');
  const startAgain = page.getByRole('alert').filter({ hasText: 'Who sees' });
  // Every start this page sends, by how the server answered it.
  const starts: number[] = [];
  page.on('response', (answer) => {
    if (answer.request().method() === 'POST' && answer.url().endsWith('/sessions'))
      starts.push(answer.status());
  });
  await elsewhere.show(false);
  await page.goto(`/${gamma.slug}/focus`);
  await expect(page.getByText('Only you see this while you work.')).toBeVisible();
  await field.fill(on);

  // On another device she chooses to be seen. The first click of a double click is refused, and
  // its second click arrives once the new sentence stands there, before she can have read it.
  await elsewhere.show(true);
  const box = await button(page, 'Start session').boundingBox();
  if (!box) throw new Error('Start session is not drawn.');
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.click(x, y);
  await expect(startAgain).toBeVisible();
  // The second press of the same gesture, as a browser counts it: its click is the second.
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });

  // The same with Enter held down in the field: the key's repeats send nothing.
  await elsewhere.show(false);
  await field.focus();
  await page.keyboard.down('Enter');
  await expect(page.getByText('Only you see this while you work.')).toBeVisible();
  await expect(startAgain).toBeVisible();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');

  // A press of its own starts the session, on the words she types now. Had the rest of either
  // gesture pressed anything, the form would be gone, or a session on her first words would
  // stand in the way of this one.
  await field.fill('Read the guidelines');
  await page.keyboard.press('Enter');
  await expect(title(page, 'Read the guidelines')).toBeVisible();
  expect(starts).toEqual([409, 409, 201]);
  expect(await carl.working()).toEqual([]);
  await carl.close();
  await elsewhere.close();
});

test('A refused start that lost its task and whose sentence changed says both, and brings what it says into view on the narrowest phone @phone', async ({
  page,
  playwright,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const clear = { why: 'It matters.', done: 'It is done.' };
  const { id } = await gamma.task({ title: 'Book the hall', ...clear, state: 'open' });
  const elsewhere = await browserOf(playwright.request, page, gamma, 'nora');
  await gamma.send('POST', `${gamma.at}/tasks/${id}/claim`);
  await page.setViewportSize(narrowest);
  await page.goto(`/${gamma.slug}/focus`);
  await page.getByLabel('Or pick one of your tasks').selectOption({ label: 'Book the hall' });

  // On another device she gives the task back and chooses "Only you". Here she presses Start.
  await gamma.send('POST', `${gamma.at}/tasks/${id}/give-back`, { reason: 'No time this week.' });
  await elsewhere.show(false);
  await button(page, 'Start session').click();
  const said = page.getByRole('alert');
  await expect(said.filter({ hasText: 'That task is no longer in your hands.' })).toBeVisible();
  await expect(
    said.filter({ hasText: 'Who sees what you are working on has changed.' }),
  ).toBeVisible();
  // Both stand in the window, over the bar of places, with the button they are about.
  const bar = await page.locator('[data-bar]').boundingBox();
  for (const line of await said.all()) {
    const box = await line.boundingBox();
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
  }
  await expect(button(page, 'Start session')).toBeInViewport({ ratio: 1 });
  expect(await misfits(page)).toEqual([]);
  await expectNoAccessibilityViolations(page);
  await elsewhere.close();
});

test('A profile saved from a page that was drawn before I chose “Only you” does not undo the choice @phone', async ({
  page,
  playwright,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const carl = await browserOf(playwright.request, page, gamma, 'carl');
  const elsewhere = await browserOf(playwright.request, page, gamma, 'nora');
  await openProfile(page, gamma);
  await expect(seenBy(page)).toHaveValue('members');

  // On another device she chooses "Only you" and starts a session under that sentence.
  await elsewhere.show(false);
  await elsewhere.start('Draft the partner email', 25);
  expect(await carl.working()).toEqual([]);
  // Here, on the page drawn before, she changes another field and saves.
  await page.getByLabel('What you study or work on').fill('Biology student');
  await button(page, 'Save changes').click();
  await expect(page.getByText('Profile saved.')).toBeVisible();
  // The save said nothing of a choice she did not touch: it stands, the page now shows it, and
  // her session is still told to nobody.
  await expect(seenBy(page)).toHaveValue('only-me');
  expect(await carl.working()).toEqual([]);

  // A choice she does make on this page is saved as before.
  await seenBy(page).selectOption({ label: 'The members of Gamma' });
  await button(page, 'Save changes').click();
  await expect(seenBy(page)).toHaveValue('members');
  expect(await carl.working()).toEqual(['Nora Example: Draft the partner email']);
  await carl.close();
  await elsewhere.close();
});

test('The line under the field keeps its room: the button does not move when the error comes @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  for (const size of sizes) {
    await page.setViewportSize(size);
    await page.goto(`/${gamma.slug}/focus`);
    await expect(page.getByText('Your chapter sees this while you work.')).toBeVisible();
    // Under the field's top, wherever the page is scrolled to: the error takes the keyboard to the field.
    const under = async () =>
      ((await button(page, 'Start session').boundingBox())?.y ?? 0) -
      ((await page.getByLabel('What are you working on?').boundingBox())?.y ?? 0);
    const stood = await under();
    await button(page, 'Start session').click();
    await expect(
      page.getByText('Say what you are working on, or pick one of your tasks.'),
    ).toBeVisible();
    expect(await under(), `${size.width} wide`).toBe(stood);
  }
});
