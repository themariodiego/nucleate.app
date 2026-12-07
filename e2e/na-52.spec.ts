import { expect, type Locator, type Page } from '@playwright/test';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { button, done, minutesPass, openSession, start, started, time } from './support/focus';
import { gammaWith } from './support/gamma';
import { misfits } from './support/measure';

const narrowest = { width: 320, height: 568 };
const sizes = [{ width: phone.viewport.width, height: phone.viewport.height }, narrowest];
type Gamma = Awaited<ReturnType<typeof gammaWith>>;

const share = (page: Page) => page.getByRole('checkbox', { name: 'Share to the feed' });
/** The choice as a person reads it, which is what its film moves in on: the box with its words. */
const sharing = (page: Page) => page.locator('label', { has: share(page) });
const tooShort = (page: Page) =>
  page.getByText('A session shorter than five minutes is not recorded.');
/** The chapter's news on Home. */
const feed = (page: Page) => page.getByRole('list', { name: 'Feed' });

/** Nora, a member of Gamma, so many minutes into a session with no limit, on its screen. */
async function inSession(page: Page, gamma: Gamma, on: string, minutes: number) {
  await started(gamma, { label: on, minutes: null });
  await minutesPass(page, gamma, minutes);
  await openSession(page, gamma, on);
}

async function noraInGamma(page: Page) {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  return gamma;
}

async function openHome(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/home`);
  await expect(feed(page)).toBeVisible();
}

/** An entry of the feed, which lies under Home's first cards: scrolled to, and named for the film. */
async function shown(entry: Locator) {
  await entry.scrollIntoViewIfNeeded();
  return closeUp(entry);
}

const clocks = new WeakSet<Page>();
/**
 * Stops the page's clock for a step that names a toast, which would otherwise leave after four
 * seconds. The clock is installed once for a page, and resumed after the step.
 */
async function stopClock(page: Page) {
  if (!clocks.has(page)) await page.clock.install();
  clocks.add(page);
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
}

/** Nora's last session was shared, so sharing is what she is offered first. */
async function lastWasShared(page: Page, gamma: Gamma) {
  await inSession(page, gamma, 'Invite the partners', 25);
  await button(page, 'End').click();
  await share(page).check();
  await done(page).fill('Sent the invitations');
  await button(page, 'End session').click();
  await expect(start(page)).toBeVisible();
}

/** Where a thing stands in the window, from its top. */
const topOf = async (thing: Locator) => (await thing.boundingBox())?.y;

/** Enter held down on a button: one press, and then the key's repeats, as a browser sends them. */
async function holdEnterOn(page: Page, pressed: Locator) {
  await pressed.focus();
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
}

test('AC1: when I end a session I write one line on what I got done @phone', async ({ page }) => {
  const gamma = await noraInGamma(page);
  const on = 'Draft the partner email';

  await test.step('Nora is 25 minutes into a session', async () => {
    await inSession(page, gamma, on, 25);
    await expect(closeUp(time(page))).toHaveText(/^25:\d\d$/);
  });
  await test.step('End: she is asked for one line on what she got done', async () => {
    await button(page, 'End').click();
    await expect(closeUp(done(page))).toBeFocused();
    await expect(done(page)).toHaveValue('');
    // The session goes on until she ends it, and she can go back to it.
    await expect(time(page)).toHaveText(/^25:\d\d$/);
    await expect(button(page, 'Keep going')).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('End session with nothing written: she is told what is missing', async () => {
    const stood = await topOf(button(page, 'End session'));
    await button(page, 'End session').click();
    await expect(closeUp(page.getByText('Say in one line what you got done.'))).toBeVisible();
    await expect(done(page)).toBeFocused();
    // The card is in the middle of the window: the line that came has its room, and nothing moved.
    expect(await topOf(button(page, 'End session'))).toBe(stood);
    await expect(time(page)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('On a phone the question fits, and nothing sticks out', async () => {
    const window = page.viewportSize();
    for (const size of sizes) {
      await page.setViewportSize(size);
      await expect(done(page)).toBeVisible();
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 390 and 320 wide the question reads the same', 'bottom');
    if (window) await page.setViewportSize(window);
  });
  await test.step('She writes her line, and reloads by mistake: End, and her line is still there', async () => {
    await done(page).fill('Sent the email to three partners');
    await page.reload();
    await button(page, 'End').click();
    await expect(closeUp(done(page))).toHaveValue('Sent the email to three partners');
  });
  await test.step('End session: the session is recorded, and she is back where a session starts', async () => {
    await stopClock(page);
    await button(page, 'End session').click();
    await expect(closeUp(page.getByText('Session recorded.'))).toBeVisible();
    await expect(start(page)).toBeVisible();
  });
});

test('AC2: I choose whether to share it to the feed, and my last choice is remembered @phone', async ({
  page,
}) => {
  const gamma = await noraInGamma(page);
  const [kept, shared] = [
    'Read the grant guidelines twice',
    'Sent the invitations to all partners',
  ];

  await test.step('Nora ends her first session: sharing to the feed is hers to choose, and not chosen', async () => {
    await inSession(page, gamma, 'Read the grant guidelines', 30);
    await button(page, 'End').click();
    await expect(closeUp(sharing(page))).toBeVisible();
    await expect(share(page)).not.toBeChecked();
    await expect(
      closeUp(page.getByText('Your chapter sees this line, what you worked on and for how long.')),
    ).toBeVisible();
  });
  await test.step('She ends it without sharing: the feed says nothing of it', async () => {
    await done(page).fill(kept);
    await button(page, 'End session').click();
    await expect(page.getByText('Session recorded.')).toBeVisible();
    await openHome(page, gamma);
    await expect(await shown(feed(page).getByRole('listitem').first())).toContainText(
      'joined the chapter',
    );
    await expect(page.getByText(kept)).toHaveCount(0);
    await expect(feed(page).getByText('shared a session')).toHaveCount(0);
  });
  await test.step('Her next session: the choice is as she left it. This time she shares', async () => {
    await inSession(page, gamma, 'Invite the partners', 50);
    await button(page, 'End').click();
    await expect(share(page)).not.toBeChecked();
    await done(page).fill(shared);
    await share(page).check();
    await expect(closeUp(sharing(page))).toBeVisible();
    await expect(share(page)).toBeChecked();
  });
  await test.step('End session: her line is in the chapter’s feed', async () => {
    await button(page, 'End session').click();
    await expect(page.getByText('Session shared to the feed.')).toBeVisible();
    await openHome(page, gamma);
    await expect(
      await shown(feed(page).getByText(`Nora Example shared a session “${shared}”.`)),
    ).toBeVisible();
    await expect(page.getByText(kept)).toHaveCount(0);
  });
  await test.step('The entry opens what she shared: the line, what she worked on and for how long', async () => {
    await feed(page).getByRole('link', { name: shared }).click();
    await expect(page.getByRole('heading', { level: 1, name: shared })).toBeVisible();
    await expect(closeUp(page.getByText('50 minutes on “Invite the partners”.'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The session after that: her last choice is remembered, and sharing is chosen', async () => {
    await inSession(page, gamma, 'Book the room', 10);
    await button(page, 'End').click();
    await expect(closeUp(sharing(page))).toBeVisible();
    await expect(share(page)).toBeChecked();
  });
  await test.step('She unticks it and keeps going: at End again, and after a reload, it is as she left it', async () => {
    await share(page).uncheck();
    await button(page, 'Keep going').click();
    await button(page, 'End').click();
    await expect(share(page)).not.toBeChecked();
    await page.reload();
    await button(page, 'End').click();
    await expect(closeUp(sharing(page))).toBeVisible();
    await expect(share(page)).not.toBeChecked();
  });
  await test.step('End session: this one stays her own, and the feed has the one session she shared', async () => {
    await done(page).fill('Booked the room for Thursday');
    await button(page, 'End session').click();
    await expect(page.getByText('Session recorded.')).toBeVisible();
    await openHome(page, gamma);
    await expect(await shown(feed(page).getByText('shared a session'))).toHaveCount(1);
    await expect(page.getByText('Booked the room for Thursday')).toHaveCount(0);
  });
});

test('AC3: a session shorter than five minutes is not recorded @phone', async ({ page }) => {
  const gamma = await noraInGamma(page);
  const on = 'Tidy the shared folder';
  await lastWasShared(page, gamma);

  await test.step('Nora is four minutes into a session', async () => {
    await inSession(page, gamma, on, 4);
    await expect(closeUp(time(page))).toHaveText(/^4:\d\d$/);
  });
  await test.step('End: she is told it will not be recorded, and is asked for no line', async () => {
    await button(page, 'End').click();
    await expect(closeUp(tooShort(page))).toBeVisible();
    await expect(done(page)).toHaveCount(0);
    await expect(share(page)).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Keep going, and a minute later End: at five minutes she is asked for her line', async () => {
    await button(page, 'Keep going').click();
    await minutesPass(page, gamma, 1);
    await page.reload();
    await button(page, 'End').click();
    await expect(closeUp(done(page))).toBeVisible();
    await expect(tooShort(page)).toHaveCount(0);
  });
  await test.step('She writes it: sharing is chosen, as when she last ended a session', async () => {
    await done(page).fill('Tidied the folder');
    await expect(closeUp(sharing(page))).toBeVisible();
    await expect(share(page)).toBeChecked();
  });
  await test.step('End session: this session is recorded and shared', async () => {
    await stopClock(page);
    await button(page, 'End session').click();
    await expect(closeUp(page.getByText('Session shared to the feed.'))).toBeVisible();
    await expect(start(page)).toBeVisible();
  });
  await page.clock.resume();
  await test.step('A new session, ended after four minutes: it is over, and was not recorded', async () => {
    await inSession(page, gamma, 'Rename the files', 4);
    await button(page, 'End').click();
    await expect(tooShort(page)).toBeVisible();
    await stopClock(page);
    await button(page, 'End session').click();
    await expect(closeUp(page.getByText('Session not recorded.'))).toBeVisible();
    // This page was opened with its clock in the test's hand: a second of it lets the form come.
    await page.clock.runFor(1000);
    await expect(start(page)).toBeVisible();
  });
  await page.clock.resume();
  await test.step('The feed has the two sessions she shared, and nothing of the short one', async () => {
    await openHome(page, gamma);
    await expect(await shown(feed(page).getByText('“Tidied the folder”'))).toBeVisible();
    await expect(feed(page).getByText('shared a session')).toHaveCount(2);
  });
  await test.step('Her next session, five minutes in: sharing is still chosen, for the short one left no trace', async () => {
    await inSession(page, gamma, 'Write the summary', 5);
    await button(page, 'End').click();
    await expect(closeUp(sharing(page))).toBeVisible();
    await expect(share(page)).toBeChecked();
  });
});

test('One gesture is one press: a double click or a held Enter does not press what comes to stand there', async ({
  page,
}) => {
  const gamma = await noraInGamma(page);
  const line = 'Sent the email to three partners';
  const missing = page.getByText('Say in one line what you got done.');
  // The worst case: her last session was shared, so what ends unseen would go to the feed.
  await lastWasShared(page, gamma);
  await inSession(page, gamma, 'Draft the partner email', 25);
  const asked: string[] = [];
  page.on('request', (request) => {
    const [, change] = /\/sessions\/[^/]+\/(\w+)$/.exec(request.url()) ?? [];
    if (request.method() === 'POST' && change) asked.push(change);
  });

  await test.step('Enter held down on End: the question, and no answer given for her', async () => {
    await holdEnterOn(page, button(page, 'End'));
    await expect(done(page)).toBeFocused();
    await expect(missing).toHaveCount(0);
  });
  await test.step('With a line kept from before, Enter held down on Keep going: the session goes on, not paused', async () => {
    await done(page).fill(line);
    await holdEnterOn(page, button(page, 'Keep going'));
    await expect(button(page, 'Pause')).toBeVisible();
    await expect(page.getByText('Focusing')).toBeVisible();
  });
  await test.step('Enter held down on End: the step with her line, and the session has not ended', async () => {
    await holdEnterOn(page, button(page, 'End'));
    await expect(done(page)).toHaveValue(line);
  });
  await test.step('A double click on Keep going, and one on End: the same', async () => {
    await button(page, 'Keep going').dblclick();
    await expect(button(page, 'Pause')).toBeVisible();
    await button(page, 'End').dblclick();
    await expect(done(page)).toHaveValue(line);
    await button(page, 'Keep going').dblclick();
    await expect(page.getByText('Focusing')).toBeVisible();
  });
  await test.step('A press of its own works as ever: Pause, End, and End session ends the session once', async () => {
    await button(page, 'Pause').click();
    await expect(page.getByText('Paused')).toBeVisible();
    await button(page, 'End').click();
    await button(page, 'End session').dblclick();
    await expect(page.getByText('Session shared to the feed.')).toBeVisible();
    // Nothing but those two presses reached the store.
    expect(asked).toEqual(['pause', 'end']);
  });
});

test('A short step whose session passes five minutes says so where it stood, and End session then asks for the line @phone', async ({
  page,
}) => {
  const gamma = await noraInGamma(page);
  await inSession(page, gamma, 'Tidy the shared folder', 4);
  await button(page, 'End').click();
  await expect(tooShort(page)).toBeVisible();
  const stood = await topOf(button(page, 'End session'));

  // The page is behind the store, as it is for a second at the five-minute line.
  await minutesPass(page, gamma, 1);
  await button(page, 'End session').click();
  await expect(
    page.getByText('Five minutes have passed. This session will be recorded.'),
  ).toBeVisible();
  await expect(tooShort(page)).toHaveCount(0);
  await expect(done(page)).toHaveCount(0);
  expect(await topOf(button(page, 'End session'))).toBe(stood);
  await expectNoAccessibilityViolations(page);

  await button(page, 'End session').click();
  await expect(done(page)).toBeFocused();
  await done(page).fill('Tidied the folder');
  await button(page, 'End session').click();
  await expect(page.getByText('Session recorded.')).toBeVisible();
});

test('Where nothing keeps going, paused or with the time up, the way back from the step is Back', async ({
  page,
}) => {
  const gamma = await noraInGamma(page);
  await inSession(page, gamma, 'Draft the partner email', 25);
  await button(page, 'Pause').click();
  await button(page, 'End').click();
  await expect(button(page, 'Keep going')).toHaveCount(0);
  await button(page, 'Back').click();
  await expect(button(page, 'Resume')).toBeVisible();
  await button(page, 'End').click();
  await done(page).fill('Sent the email');
  await button(page, 'End session').click();
  await expect(start(page)).toBeVisible();

  await started(gamma, { label: 'Read the guidelines', minutes: 25 });
  await minutesPass(page, gamma, 26);
  await openSession(page, gamma, 'Read the guidelines');
  await expect(page.getByText('Time is up')).toBeVisible();
  await button(page, 'End').click();
  await expect(button(page, 'Keep going')).toHaveCount(0);
  await button(page, 'Back').click();
  await expect(button(page, 'End')).toBeVisible();
});

test('An End session that gets no answer says so and keeps the line; pressed again, it ends', async ({
  page,
}) => {
  const gamma = await noraInGamma(page);
  // The narrowest phone, where the card fills the window and the line under it has the least room.
  await page.setViewportSize(narrowest);
  await inSession(page, gamma, 'Draft the partner email', 25);
  await button(page, 'End').click();
  await done(page).fill('Sent the email to three partners');
  await page.route('**/sessions/*/end', (route) => route.abort());
  await button(page, 'End session').click();
  await expect(page.getByRole('alert')).toHaveText(
    'That did not work. Check your connection and try again.',
  );
  await expect(page.getByRole('alert')).toBeInViewport({ ratio: 1 });
  await expect(done(page)).toHaveValue('Sent the email to three partners');
  await page.unroute('**/sessions/*/end');
  await button(page, 'End session').click();
  await expect(page.getByText('Session recorded.')).toBeVisible();
});

test('After four hours with no time worked nothing is asked or recorded; with time, the line is asked', async ({
  page,
}) => {
  const gamma = await noraInGamma(page);
  await started(gamma, { label: 'Clean up the contact list', minutes: null });
  await minutesPass(page, gamma, 241);
  await page.goto(`/${gamma.slug}/session`);
  const really = page.getByLabel('How long did you really work?', { exact: true });
  await really.selectOption({ label: '45 minutes' });
  await button(page, 'Save time').click();
  await expect(page.getByText('Say in one line what you got done.')).toBeVisible();
  await expect(done(page)).toBeFocused();

  await really.selectOption({ label: 'No time' });
  await expect(page.getByText('With no time, nothing is recorded.')).toBeVisible();
  await expect(done(page)).toBeDisabled();
  await expect(share(page)).toBeDisabled();
  await expectNoAccessibilityViolations(page);
  await button(page, 'Save time').click();
  await expect(page.getByText('Session not recorded.')).toBeVisible();
  await expect(start(page)).toBeVisible();
});
