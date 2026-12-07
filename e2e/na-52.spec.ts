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

/** Stops the page's clock for a step that names a toast, which would otherwise leave after four seconds. */
async function stopClock(page: Page) {
  await page.clock.install();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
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
    await button(page, 'End session').click();
    await expect(closeUp(page.getByText('Say in one line what you got done.'))).toBeVisible();
    await expect(done(page)).toBeFocused();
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
});

test('AC3: a session shorter than five minutes is not recorded @phone', async ({ page }) => {
  const gamma = await noraInGamma(page);
  const on = 'Tidy the shared folder';
  // Her last session was shared, so sharing is what she would be offered first.
  await inSession(page, gamma, 'Invite the partners', 25);
  await button(page, 'End').click();
  await share(page).check();
  await done(page).fill('Sent the invitations');
  await button(page, 'End session').click();
  await expect(start(page)).toBeVisible();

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
    await button(page, 'End session').click();
    await expect(page.getByText('Session shared to the feed.')).toBeVisible();
    await expect(closeUp(start(page))).toBeVisible();
  });
  await test.step('A new session, ended after four minutes: it is over, and was not recorded', async () => {
    await inSession(page, gamma, 'Rename the files', 4);
    await button(page, 'End').click();
    await expect(tooShort(page)).toBeVisible();
    await stopClock(page);
    await button(page, 'End session').click();
    await expect(closeUp(page.getByText('Session not recorded.'))).toBeVisible();
    await expect(start(page)).toBeVisible();
  });
  await page.clock.resume();
  await test.step('The feed has the two sessions she shared, and nothing of the short one', async () => {
    await openHome(page, gamma);
    await expect(await shown(feed(page).getByText('“Tidied the folder”'))).toBeVisible();
    await expect(feed(page).getByText('shared a session')).toHaveCount(2);
  });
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
