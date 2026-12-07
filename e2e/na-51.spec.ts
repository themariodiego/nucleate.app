import { randomUUID } from 'node:crypto';
import { outboxSchema } from '@nucleate/shared';
import { focusSchema, type StartFocus } from '@nucleate/shared/focus';
import { expect, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { gammaWith, ownPage, startingTasks } from './support/gamma';
import { misfits } from './support/measure';
import { holdMemberResponse } from './support/member-tab';

const onPhone = { width: phone.viewport.width, height: phone.viewport.height };
const narrowest = { width: 320, height: 568 };
const seedToken = { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` };
const [, meetup = ''] = startingTasks;

type Gamma = Awaited<ReturnType<typeof gammaWith>>;

const title = (page: Page, words: string) => page.getByRole('heading', { level: 1, name: words });
/** The way to Focus that every screen of a chapter has: in the rail, or in a phone's bar. */
const toFocus = (page: Page) =>
  page.getByRole('navigation', { name: 'Places' }).getByRole('link', { name: 'Focus' });
const working = (page: Page) => page.getByLabel('What are you working on?', { exact: true });
const myTasks = (page: Page) => page.getByLabel('Or pick one of your tasks', { exact: true });
const lengths = (page: Page) => page.getByRole('radiogroup', { name: 'How long?' });
const length = (page: Page, name: string) => lengths(page).getByRole('radio', { name });
const start = (page: Page) => page.getByRole('button', { name: 'Start session' });
/** The time of the session: what is left of a length, or what has been worked with no limit. */
const time = (page: Page) => page.getByRole('timer');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** The names of every button on the screen, in the order they stand. */
const buttons = (page: Page) => page.getByRole('button').allInnerTexts();
/** The question a session is asked when it was left running for four hours. */
const stopped = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'This session stopped after four hours' });
const really = (page: Page) => page.getByLabel('How long did you really work?', { exact: true });

/** Starts a session as whoever is signed in, as their page would. */
const started = (gamma: Gamma, session: Omit<StartFocus, 'id' | 'taskId'>) =>
  gamma.send('POST', `${gamma.at}/sessions`, { id: randomUUID(), taskId: null, ...session }, 201);

/** The session of whoever is signed in, as the server tells it, or null. */
const current = async (gamma: Gamma) =>
  focusSchema.parse(await (await gamma.send('GET', `${gamma.at}/sessions`)).json()).session;

/**
 * Lets minutes pass for the session of whoever is signed in, and for nothing else: the local
 * app's one way to see an hour of a session without waiting for it
 * (`POST /api/demo/c/:chapter/session-minutes-pass`).
 */
async function minutesPass(page: Page, gamma: Gamma, minutes: number) {
  const sent = await page.request.post(`/api/demo/c/${gamma.slug}/session-minutes-pass`, {
    headers: seedToken,
    data: { minutes },
  });
  expect(sent.status(), `${minutes} minutes pass`).toBe(204);
}

/** What a member does who comes back to a tab she left open: the window gets her attention again. */
const comeBack = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')));

/** A sign-in link for one of Gamma's people, asked for as the sign-in screen asks and read from the local outbox. */
async function signInLink(page: Page, gamma: Gamma, who: Parameters<Gamma['email']>[0]) {
  const email = gamma.email(who);
  const asked = await page.request.post('/api/sign-in/links', {
    headers: ownPage(),
    data: { email },
  });
  expect(asked.ok(), 'A sign-in link is asked for').toBe(true);
  const link = async () =>
    outboxSchema
      .parse(
        await (
          await page.request.get(`/api/demo/outbox?to=${email}`, { headers: seedToken })
        ).json(),
      )
      .find((letter) => letter.link.includes('/sign-in#'))?.link ?? '';
  await expect.poll(link).not.toBe('');
  return link();
}

/** Opens the session screen and waits until it has the session. */
async function openSession(page: Page, gamma: Gamma, on: string) {
  await page.goto(`/${gamma.slug}/session`);
  await expect(title(page, on)).toBeVisible();
}

test('AC1: from any screen I start a session on my own words or one of my tasks, for 25, 50 or 90 minutes or with no limit @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const task = (await gamma.kept()).tasks.find((one) => one.title === meetup);
  await gamma.send('POST', `${gamma.at}/tasks/${task?.id ?? ''}/claim`, {});

  await test.step('Nora, a member of Gamma, is on Board and presses Focus', async () => {
    await page.goto(`/${gamma.slug}/board`);
    await expect(title(page, 'Board')).toBeVisible();
    await toFocus(page).click();
    await expect(title(page, 'Focus')).toBeVisible();
    await expect(closeUp(working(page))).toBeVisible();
  });
  await test.step('She is offered 25, 50 or 90 minutes, or no limit; 25 is chosen', async () => {
    await expect(lengths(page).getByRole('radio')).toHaveCount(4);
    for (const name of ['25 minutes', '50 minutes', '90 minutes', 'No limit'])
      await expect(length(page, name)).toBeVisible();
    await expect(length(page, '25 minutes')).toBeChecked();
    await expect(closeUp(lengths(page))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Start session with nothing said: she is told what is missing', async () => {
    await start(page).click();
    await expect(
      closeUp(page.getByText('Say what you are working on, or pick one of your tasks.')),
    ).toBeVisible();
    await expect(working(page)).toBeFocused();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She says what she is working on, chooses 50 minutes and starts', async () => {
    await working(page).fill('Draft the partner email');
    await length(page, '50 minutes').check();
    await start(page).click();
    await expect(title(page, 'Draft the partner email')).toBeVisible();
    await expect(closeUp(time(page))).toHaveText(/^(50:00|49:5\d)$/);
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/session$`));
  });
  await test.step('End: she is back where a session starts', async () => {
    await button(page, 'End').click();
    await expect(closeUp(start(page))).toBeVisible();
    await expect(working(page)).toHaveValue('');
  });
  await test.step('From a task she holds, she presses Focus and picks that task, with no limit', async () => {
    await page.goto(`/${gamma.slug}/task/${task?.id ?? ''}`);
    await expect(title(page, meetup)).toBeVisible();
    await toFocus(page).click();
    await closeUp(myTasks(page)).selectOption({ label: meetup });
    await length(page, 'No limit').check();
    await start(page).click();
    await expect(title(page, meetup)).toBeVisible();
    // With no limit the time counts up from nought.
    await expect(closeUp(time(page))).toHaveText(/^0:0\d$/);
  });
  // She ends it, as the step before this one has shown.
  await button(page, 'End').click();
  await expect(start(page)).toBeVisible();
  for (const [name, shown] of [
    ['25 minutes', /^(25:00|24:5\d)$/],
    ['90 minutes', /^1:(30:00|29:5\d)$/],
  ] as const) {
    await test.step(`${name}: the session starts at that length`, async () => {
      await working(page).fill('Read the grant guidelines');
      await length(page, name).check();
      await start(page).click();
      await expect(closeUp(time(page))).toHaveText(shown);
    });
    // Between two lengths she ends the session, which the step above this loop has shown.
    await button(page, 'End').click();
    await expect(start(page)).toBeVisible();
  }
});

test('AC2: the session screen shows the orb, the time, Pause and End, and nothing else @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const on = 'Write the meetup agenda';
  await started(gamma, { label: on, minutes: 25 });
  const card = page.getByRole('main');
  const orb = card.locator('.orb');

  await test.step('Nora is in a session of 25 minutes', async () => {
    await openSession(page, gamma, on);
    await expect(closeUp(time(page))).toHaveText(/^2[45]:\d\d$/);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The screen is one card: the orb, what she is working on, the time, Pause and End', async () => {
    await expect(orb).toBeVisible();
    expect(await buttons(page)).toEqual(['Pause', 'End']);
    // Every word on the screen: the state, what she is working on, the time and the two buttons.
    const words = (await page.locator('body').innerText()).split('\n').filter(Boolean);
    expect(words).toEqual(['Focusing', on, expect.stringMatching(/^2[45]:\d\d$/), 'Pause', 'End']);
    // Nothing of the chapter's own frame: no rail or bar, no logotype, no bell, no link.
    for (const role of ['navigation', 'banner', 'link', 'textbox'] as const)
      await expect(page.getByRole(role), role).toHaveCount(0);
    await caption(page, 'Nothing else is on the screen: no rail, no bell, no link', 'bottom');
  });
  await test.step('While she works in another window the card stays, and the time counts on', async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    const left = await time(page).innerText();
    await expect(closeUp(time(page))).not.toHaveText(left);
    await expect(title(page, on)).toBeVisible();
    await comeBack(page);
    await expect(time(page)).toHaveText(/^2[45]:\d\d$/);
  });
  await test.step('The orb is half as wide as its card', async () => {
    const [orbBox, cardBox] = [await orb.boundingBox(), await card.boundingBox()];
    const share = (orbBox?.width ?? 0) / (cardBox?.width ?? 1);
    expect(share, 'The orb’s share of the card’s width').toBeGreaterThan(0.4);
    expect(share, 'The orb’s share of the card’s width').toBeLessThanOrEqual(0.5);
  });
  await test.step('Pause: the card says so, and offers Resume', async () => {
    await button(page, 'Pause').click();
    await expect(closeUp(page.getByText('Paused', { exact: true }))).toBeVisible();
    expect(await buttons(page)).toEqual(['Resume', 'End']);
  });
  await test.step('Ten minutes pass while it is paused: the time stands still', async () => {
    const held = await time(page).innerText();
    await minutesPass(page, gamma, 10);
    await comeBack(page);
    await expect(time(page)).toHaveText(held);
    await expect.poll(async () => (await current(gamma))?.state).toBe('paused');
    await expect(closeUp(time(page))).toHaveText(held);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Resume: the time counts on from where it stood', async () => {
    const held = await time(page).innerText();
    await button(page, 'Resume').click();
    await expect(page.getByText('Focusing', { exact: true })).toBeVisible();
    expect(await buttons(page)).toEqual(['Pause', 'End']);
    await expect(closeUp(time(page))).not.toHaveText(held);
    await expect(time(page)).toHaveText(/^2[45]:\d\d$/);
  });
  await test.step('On a phone the card reads the same, and nothing sticks out', async () => {
    for (const size of [onPhone, narrowest]) {
      await page.setViewportSize(size);
      await openSession(page, gamma, on);
      expect(await buttons(page)).toEqual(['Pause', 'End']);
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 390 and 320 wide the card reads the same', 'bottom');
  });
  await test.step('End: the session is over, and she is back where a session starts', async () => {
    await button(page, 'End').click();
    await expect(closeUp(start(page))).toBeVisible();
    expect(await current(gamma)).toBeNull();
  });
});

test('AC3: after a reload, and on another device, my session is still running with the right time @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const on = 'Read the grant guidelines';
  await started(gamma, { label: on, minutes: 50 });

  await test.step('Nora is in a session of 50 minutes', async () => {
    await openSession(page, gamma, on);
    await expect(closeUp(time(page))).toHaveText(/^(50:00|49:5\d)$/);
  });
  await test.step('Twenty minutes pass, and she reloads: thirty minutes are left', async () => {
    await minutesPass(page, gamma, 20);
    await page.reload();
    await expect(title(page, on)).toBeVisible();
    await expect(closeUp(time(page))).toHaveText(/^(30:00|29:5\d)$/);
    await expect(page.getByText('Focusing', { exact: true })).toBeVisible();
  });
  await test.step('She picks up her phone, which knows nothing of her yet, and signs in by a link', async () => {
    // Another device: nothing the first one kept, a phone's window and a sign-in of its own.
    await page.evaluate(() => {
      localStorage.clear();
      sessionStorage.clear();
    });
    await page.context().clearCookies();
    await page.setViewportSize(onPhone);
    await page.goto(await signInLink(page, gamma, 'nora'));
    await expect(closeUp(title(page, 'Home'))).toBeVisible();
  });
  await test.step('On the phone she presses Focus: the same session, with the same time', async () => {
    await toFocus(page).click();
    await expect(title(page, on)).toBeVisible();
    await expect(closeUp(time(page))).toHaveText(/^(30:00|29:\d\d)$/);
    expect(await buttons(page)).toEqual(['Pause', 'End']);
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page);
  });
});

test('AC4: a session left running stops after four hours and asks me how long I really worked @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const on = 'Clean up the contact list';
  await started(gamma, { label: on, minutes: null });

  await test.step('Nora starts a session with no limit, and leaves it running', async () => {
    await openSession(page, gamma, on);
    await expect(closeUp(time(page))).toHaveText(/^0:[0-5]\d$/);
  });
  await test.step('Three hours and fifty-nine minutes later it is still counting', async () => {
    await minutesPass(page, gamma, 239);
    await comeBack(page);
    await expect(closeUp(time(page))).toHaveText(/^3:59:\d\d$/);
    expect(await buttons(page)).toEqual(['Pause', 'End']);
  });
  await test.step('After four hours it has stopped, and asks how long she really worked', async () => {
    await minutesPass(page, gamma, 2);
    await comeBack(page);
    await expect(closeUp(stopped(page))).toBeVisible();
    await expect(page.getByText(on, { exact: true })).toBeVisible();
    await expect(really(page)).toBeVisible();
    await expect(time(page)).toHaveCount(0);
    expect(await buttons(page)).toEqual(['Save time']);
    expect((await current(gamma))?.state).toBe('stopped');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Until she answers, Save time cannot be used, and says why', async () => {
    const save = button(page, 'Save time');
    await expect(closeUp(really(page))).toHaveValue('');
    await expect(closeUp(page.getByText('Choose how long you worked first.'))).toBeVisible();
    await expect(save).toHaveAttribute('aria-disabled', 'true');
    await expect(save).toHaveAccessibleDescription('Choose how long you worked first.');
    // It keeps its place for the keyboard, and a press on it does nothing.
    await save.focus();
    await page.keyboard.press('Enter');
    await expect(stopped(page)).toBeVisible();
    expect((await current(gamma))?.state).toBe('stopped');
  });
  await test.step('She answers one and a half hours: Save time can be used', async () => {
    await really(page).selectOption({ label: '1 hour 30 minutes' });
    await expect(closeUp(really(page))).toHaveValue('m90');
    await expect(button(page, 'Save time')).not.toHaveAttribute('aria-disabled');
  });
  await test.step('She saves: the session is over, and she is back where a session starts', async () => {
    await button(page, 'Save time').click();
    await expect(closeUp(start(page))).toBeVisible();
    await expect(title(page, 'Focus')).toBeVisible();
    expect(await current(gamma)).toBeNull();
  });
  await test.step('On a phone the question fits, and nothing sticks out', async () => {
    await started(gamma, { label: on, minutes: null });
    await minutesPass(page, gamma, 241);
    for (const size of [onPhone, narrowest]) {
      await page.setViewportSize(size);
      await page.goto(`/${gamma.slug}/session`);
      await expect(stopped(page)).toBeVisible();
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 390 and 320 wide the question reads the same', 'bottom');
  });
});

test('The session card goes at once when somebody else signs in on this browser, and does not come back for them', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
  await gamma.signInAs('nora');
  const on = 'Write the meetup agenda';
  await started(gamma, { label: on, minutes: 50 });
  await openSession(page, gamma, on);
  const carls = await signInLink(page, gamma, 'carl');

  // Nora leaves her tab open. In another tab of the same browser, Carl signs in by his own link.
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  const other = await page.context().newPage();
  try {
    await other.goto(carls);
    await expect(title(other, 'Home')).toBeVisible();
    // The tab that was left says nothing of Nora's session any more, before anybody returns to it.
    await expect(title(page, on)).toHaveCount(0);
    await expect(time(page)).toHaveCount(0);
  } finally {
    await other.close();
  }
  await page.bringToFront();
  await comeBack(page);
  await expect(page.getByRole('link', { name: 'Reload' })).toBeVisible();
  await expect(page.getByText(on, { exact: true })).toHaveCount(0);
  await expect(time(page)).toHaveCount(0);
  expect(await buttons(page)).toEqual([]);
});

// The design guide's rule for a place whose controls give way (docs/DESIGN.md, section 4): the
// keyboard goes to what now stands there, and is never left on the page.
test('When the time runs out while the keyboard is on Pause, End has the keyboard', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const on = 'Write the meetup agenda';
  await started(gamma, { label: on, minutes: 25 });
  await openSession(page, gamma, on);
  await button(page, 'Pause').focus();
  await minutesPass(page, gamma, 25);
  await comeBack(page);
  await expect(page.getByText('Time is up', { exact: true })).toBeVisible();
  expect(await buttons(page)).toEqual(['End']);
  await expect(button(page, 'End')).toBeFocused();
});

for (const held of ['Pause', 'End']) {
  test(`When a session stops at four hours on a screen opened by its address, the keyboard on ${held}, the question's menu has the keyboard`, async ({
    page,
  }) => {
    const gamma = await gammaWith(page, { nora: 'member' });
    await gamma.signInAs('nora');
    const on = 'Clean up the contact list';
    await started(gamma, { label: on, minutes: null });
    await openSession(page, gamma, on);
    await button(page, held).focus();
    await minutesPass(page, gamma, 240);
    await comeBack(page);
    await expect(stopped(page)).toBeVisible();
    await expect(really(page)).toBeFocused();
  });
}

// A skeleton takes exactly the room of what replaces it (docs/DESIGN.md, section 4). The form is
// taller for a member who holds a task, which the page knows once it has read her focus.
test('Coming back to Focus, a member who holds a task sees a skeleton of the form with its task choice', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const task = (await gamma.kept()).tasks.find((one) => one.title === meetup);
  await gamma.send('POST', `${gamma.at}/tasks/${task?.id ?? ''}/claim`, {});
  const card = page.getByRole('main').locator(':scope > *').first();
  const height = () => card.evaluate((node) => node.getBoundingClientRect().height);

  await page.goto(`/${gamma.slug}/focus`);
  await expect(myTasks(page)).toBeVisible();
  const form = await height();
  await page
    .getByRole('navigation', { name: 'Places' })
    .getByRole('link', { name: 'Board' })
    .click();
  await expect(title(page, 'Board')).toBeVisible();
  const reading = await holdMemberResponse(page, `**${gamma.at}/sessions`, 'GET');
  try {
    await toFocus(page).click();
    await reading.held;
    await expect(card).toHaveAttribute('aria-busy', 'true');
    expect(await height(), 'The skeleton is as tall as the form').toBe(form);
  } finally {
    await reading.remove();
  }
  await expect(myTasks(page)).toBeVisible();
  expect(await height()).toBe(form);
});

// A device's steady clock may stand still while it sleeps, and nothing tells the page that it woke
// (MDN, Performance.now(), "Ticking during sleep"). The wall clock does not: when it has run ahead,
// the page asks the server again, with nobody pressing anything.
test('After a sleep the session screen asks for its time again by itself', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const on = 'Write the meetup agenda';
  await started(gamma, { label: on, minutes: 50 });
  await openSession(page, gamma, on);
  await expect(time(page)).toHaveText(/^(50:00|49:5\d)$/);
  // Twenty minutes pass for the session, and for the wall clock of this device alone.
  await minutesPass(page, gamma, 20);
  await page.evaluate(() => {
    const wall = Date.now.bind(Date);
    Date.now = () => wall() + 20 * 60_000;
  });
  await expect(time(page)).toHaveText(/^(30:00|29:\d\d)$/);
});
