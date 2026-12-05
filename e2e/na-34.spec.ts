import {
  activitySchema,
  addDays,
  answerBy,
  dateIn,
  dayOf,
  notificationsSchema,
  taskSchema,
  teamsSchema,
  timeOfDay,
  timeZoneOrDevice,
} from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { gammaWith, names } from './support/gamma';
import { misfits } from './support/measure';

const onPhone = { width: phone.viewport.width, height: phone.viewport.height };
const narrowest = { width: 320, height: 568 };
const desktop = { width: 1280, height: 720 };
const { SEED_TOKEN } = readSettings();
const title = (page: Page, words: string) => page.getByRole('heading', { level: 1, name: words });
/** The rows of what the member was told, on Home. */
const notifications = (page: Page) =>
  page.getByRole('list', { name: 'Notifications' }).getByRole('listitem');
/** The question under a task its holder has gone quiet on, with its two answers. */
const question = (page: Page) => page.getByRole('group', { name: 'Are you still on it?' });
const stillOnIt = (page: Page) => page.getByRole('button', { name: 'Yes, still on it' });
const snooze = (page: Page) => page.getByRole('button', { name: 'Snooze for a day' });
/** The row of the activity that holds these words. */
const activityRow = (page: Page, words: string) =>
  page.getByRole('list', { name: 'Activity' }).getByRole('listitem').filter({ hasText: words });
/** A moment as a row writes it under itself, on one clock: "Tue 1 Dec, 09:00". */
const when = (at: string, zone: string) =>
  `${dayOf(new Date(at), zone)}, ${timeOfDay(new Date(at), zone)}`;

type Gamma = Awaited<ReturnType<typeof gammaWith>>;

/**
 * A time zone where it is past nine in the morning now, and the day has hours left: the chapter's
 * nudges go out at its morning, and a test cannot wait for one. Five zones stand eight hours apart
 * at most, so one of them is always between nine and twenty-two.
 */
function whereTheMorningHasCome(now = new Date()): string {
  const zones = ['Pacific/Kiritimati', 'Asia/Tokyo', 'Europe/Copenhagen', 'America/New_York'];
  const found = [...zones, 'Pacific/Honolulu'].find((zone) => {
    const hour = Number(timeOfDay(now, zone).slice(0, 2));
    return hour >= 9 && hour < 22;
  });
  if (!found) throw new Error('No zone where it is between nine and twenty-two now.');
  return found;
}

/**
 * Lets days pass in Gamma, as whoever is signed in and with the seed token: the local app's one
 * way to see a nudge without waiting (`POST /api/demo/c/:chapter/days-pass`). Nought days wakes
 * the chapter's store once more, as a store that wakes twice does.
 */
async function daysPass(page: Page, gamma: Gamma, days: number) {
  const sent = await page.request.post(`/api/demo/c/${gamma.slug}/days-pass`, {
    headers: { Authorization: `Bearer ${SEED_TOKEN ?? ''}` },
    data: { days },
  });
  expect(sent.status(), `${days} days pass`).toBe(204);
}

/** What whoever is signed in has been told, newest first. */
const toldTo = async (gamma: Gamma) =>
  notificationsSchema.parse(await (await gamma.send('GET', `${gamma.at}/notifications`)).json())
    .notifications;

/** One of Gamma's tasks as whoever is signed in is told it. */
async function taskOf(gamma: Gamma, id: string) {
  const task = (await gamma.kept()).tasks.find((one) => one.id === id);
  if (!task) throw new Error(`Gamma has no task “${id}”.`);
  return taskSchema.parse(task);
}

/** The id of one of Gamma's people, by name, as whoever is signed in is told them. */
async function memberIdOf(gamma: Gamma, name: string) {
  const people = (await (await gamma.send('GET', `${gamma.at}/people`)).json()) as {
    people: { id: string; name: string }[];
  };
  const found = people.people.find((one) => one.name === name);
  if (!found) throw new Error(`Gamma has nobody named “${name}”.`);
  return found.id;
}

/** Makes Carl the team coordinator of Events, as Greta, so that he is the one told of its tasks (answer A7). */
async function carlCoordinatesEvents(gamma: Gamma) {
  const carl = await memberIdOf(gamma, names.carl);
  const { teams } = teamsSchema.parse(await (await gamma.send('GET', `${gamma.at}/teams`)).json());
  const events = teams.find(({ name }) => name === 'Events');
  if (!events) throw new Error('Gamma has no team Events.');
  await gamma.send('POST', `${gamma.at}/teams/${events.id}/members`, { members: [carl] });
  await gamma.send('PUT', `${gamma.at}/teams/${events.id}/coordinator`, { member: carl });
  return events.id;
}

/** Opens one task's page and waits until it is read. */
async function openTask(page: Page, slug: string, id: string, named: string) {
  await page.goto(`/${slug}/task/${id}`);
  await expect(title(page, named)).toBeVisible();
}

/** Opens Home and waits until the member's cards are there. */
async function openHome(page: Page, slug: string) {
  await page.goto(`/${slug}/home`);
  await expect(page.getByRole('heading', { level: 2, name: 'Feed' })).toBeVisible();
}

/** Brings a thing into the window, as a person scrolling to it would, and names it for the film. */
async function seen(thing: Locator) {
  await thing.scrollIntoViewIfNeeded();
  return closeUp(thing);
}

/** A task Greta publishes with all it needs, and Nora claims, as their pages would. */
async function noraHolds(gamma: Gamma, task: { title: string; due?: string; teamId?: string }) {
  await gamma.signInAs('greta');
  const written = await gamma.task({
    ...task,
    why: 'Without it the meetup has no room and no word goes out.',
    done: 'It is booked or sent, and the confirmation is in the shared folder.',
    state: 'open',
  });
  await gamma.signInAs('nora');
  await gamma.send('POST', `${gamma.at}/tasks/${written.id}/claim`);
  return written.id;
}

test('AC1: two days before the due date and on the day, I get a notification', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const zone = whereTheMorningHasCome();
  await gamma.send('PATCH', `${gamma.at}/settings`, { timeZone: zone });
  const hall = 'Book the hall for the meetup';
  const dueSoon = `Due in two days: “${hall}”.`;
  const dueToday = `Due today: “${hall}”.`;
  // Due the day after tomorrow, by the chapter's calendar: the first nudge is due this morning.
  const id = await noraHolds(gamma, { title: hall, due: addDays(dateIn(new Date(), zone), 2) });

  await test.step('Nora holds a task due in two days: on Home she is told so', async () => {
    await page.setViewportSize(onPhone);
    await openHome(page, gamma.slug);
    await expect(await seen(notifications(page).filter({ hasText: 'Due' }))).toContainText([
      dueSoon,
    ]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Two days pass, and the due date is today: a second nudge says so, over the first', async () => {
    await daysPass(page, gamma, 2);
    await openHome(page, gamma.slug);
    const due = notifications(page).filter({ hasText: 'Due' });
    // Nora has been told these two things and nothing else: the list is what the film moves in on.
    await expect(await seen(page.getByRole('list', { name: 'Notifications' }))).toBeVisible();
    await expect(due).toContainText([dueToday, dueSoon]);
    const notice = (await toldTo(gamma)).find(({ kind }) => kind === 'due-today');
    expect(notice).toBeDefined();
    const recipient = await memberIdOf(gamma, names.nora);
    await expect(due.first().getByRole('link', { name: hall })).toHaveAttribute(
      'href',
      `/${gamma.slug}/task/${id}#notice=${notice?.id}&recipient=${recipient}`,
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The chapter’s store wakes once more: nothing is written twice', async () => {
    await daysPass(page, gamma, 0);
    const told = await toldTo(gamma);
    expect(told.map(({ kind }) => kind)).toEqual(['due-today', 'due-soon']);
    await caption(page, 'Woken once more without the page: still one nudge of each kind');
  });
  await test.step('Carl and Greta, who do not hold it, are told nothing of its due date', async () => {
    for (const who of ['carl', 'greta'] as const) {
      await gamma.signInAs(who);
      expect(
        (await toldTo(gamma)).filter(({ kind }) => kind.startsWith('due')),
        who,
      ).toEqual([]);
    }
    await caption(page, 'Asked without the page: nobody but the holder is nudged');
  });
  await test.step('On a computer and the narrowest phone the nudges read the same, and nothing sticks out', async () => {
    await gamma.signInAs('nora');
    for (const size of [desktop, narrowest]) {
      await page.setViewportSize(size);
      await openHome(page, gamma.slug);
      await expect(notifications(page).filter({ hasText: 'Due' })).toHaveCount(2);
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 1280 and 320 wide the nudges read the same', 'bottom');
  });
});

test('AC2: a quiet task asks me whether I am still on it, and goes back to Open with its coordinator told when I do not answer', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const events = await carlCoordinatesEvents(gamma);
  const newsletter = 'Write the newsletter for December';
  const id = await noraHolds(gamma, { title: newsletter, teamId: events });
  const asked = `Are you still on “${newsletter}”?`;
  const zone = timeZoneOrDevice(null);

  await test.step('Seven days pass with nothing happening on Nora’s task: on Home she is asked whether she is still on it', async () => {
    await daysPass(page, gamma, 7);
    await page.setViewportSize(onPhone);
    await openHome(page, gamma.slug);
    const row = notifications(page).filter({ hasText: 'still on' });
    await expect(await seen(row)).toContainText([asked]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The task’s page asks the same, with two answers and the day it goes back to Open without one', async () => {
    await notifications(page).getByRole('link', { name: newsletter }).click();
    await expect(title(page, newsletter)).toBeVisible();
    const [quiet] = (await toldTo(gamma)).filter(({ kind }) => kind === 'quiet');
    const by = answerBy(new Date(quiet?.at ?? '')).toISOString();
    // The group is taller than a close-up on a phone: its sentence is what the film moves in on.
    await expect(await seen(question(page).getByRole('paragraph'))).toHaveText(
      `Nothing has happened on this task for a week. Without an answer by ${when(by, zone)} it goes back to Open.`,
    );
    await expect(stillOnIt(page)).toBeVisible();
    await expect(snooze(page)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  // The toast leaves after four seconds: the page's clock stops for the step that shows it.
  await page.clock.install();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await test.step('Yes, still on it: the page says so', async () => {
    await stillOnIt(page).click();
    await expect(closeUp(page.getByText('Noted. It stays yours.'))).toBeVisible();
  });
  await page.clock.resume();
  await test.step('The question is gone, the keyboard is on the next thing to do, the task is still hers, and the activity keeps her answer', async () => {
    await expect(question(page)).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Send for review' })).toBeFocused();
    await expect(page.getByText('You hold this task.')).toBeVisible();
    await expect(await seen(activityRow(page, 'is still on it'))).toContainText(
      `${names.nora} is still on it.`,
    );
    expect((await taskOf(gamma, id)).state).toBe('in progress');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('On Home the question is marked as no longer asked, and still leads to the task', async () => {
    await openHome(page, gamma.slug);
    const row = notifications(page).filter({ hasText: 'still on' });
    await expect(await seen(row)).toContainText([asked]);
    await expect(row).toContainText('No longer asked');
    const notice = (await toldTo(gamma)).find(({ kind }) => kind === 'quiet');
    expect(notice).toBeDefined();
    const recipient = await memberIdOf(gamma, names.nora);
    await expect(row.getByRole('link', { name: newsletter })).toHaveAttribute(
      'href',
      `/${gamma.slug}/task/${id}#notice=${notice?.id}&recipient=${recipient}`,
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Seven more quiet days: she is asked again', async () => {
    await daysPass(page, gamma, 7);
    await openTask(page, gamma.slug, id, newsletter);
    await expect(await seen(question(page).getByRole('heading'))).toHaveText(
      'Are you still on it?',
    );
    await expect(stillOnIt(page)).toBeVisible();
    expect((await toldTo(gamma)).filter(({ kind }) => kind === 'quiet')).toHaveLength(2);
  });
  await test.step('Three days with no answer: the task is open again, and the activity says why', async () => {
    await daysPass(page, gamma, 3);
    await openTask(page, gamma.slug, id, newsletter);
    await expect(page.getByRole('button', { name: 'Claim task' })).toBeVisible();
    await expect(question(page)).toHaveCount(0);
    await expect(await seen(activityRow(page, 'open again'))).toContainText(
      `${names.nora} did not answer whether they were still on it: it is open again.`,
    );
    expect((await taskOf(gamma, id)).state).toBe('open');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Carl, the team coordinator of Events, is told on Home', async () => {
    await gamma.signInAs('carl');
    await openHome(page, gamma.slug);
    const row = notifications(page).filter({ hasText: 'did not answer' });
    await expect(await seen(row)).toContainText([
      `${names.nora} did not answer the nudge about “${newsletter}”. It is open again.`,
    ]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Nora is told on Home too, and her questions are over', async () => {
    await gamma.signInAs('nora');
    await openHome(page, gamma.slug);
    const row = notifications(page).filter({ hasText: 'You did not answer' });
    await expect(await seen(row)).toContainText([
      `You did not answer the nudge about “${newsletter}”. It is open again.`,
    ]);
    await expect(notifications(page).filter({ hasText: 'No longer asked' })).toHaveCount(2);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Greta, a lead who is not its coordinator, is told nothing of the return', async () => {
    await gamma.signInAs('greta');
    expect((await toldTo(gamma)).filter(({ kind }) => kind === 'returned')).toEqual([]);
    await caption(page, 'Asked without the page: the coordinator and the holder alone are told');
  });
  await test.step('On a computer and the narrowest phone the activity reads the same, and nothing sticks out', async () => {
    for (const size of [desktop, narrowest]) {
      await page.setViewportSize(size);
      await openTask(page, gamma.slug, id, newsletter);
      await expect(activityRow(page, 'open again')).toBeVisible();
      await expect(activityRow(page, 'is still on it')).toBeVisible();
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 1280 and 320 wide the activity reads the same', 'bottom');
  });
});

test('AC3: I can snooze a nudge once', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const partners = 'Call the three partners about the spring talk';
  const id = await noraHolds(gamma, { title: partners });
  const zone = timeZoneOrDevice(null);
  await daysPass(page, gamma, 7);

  await test.step('Asked whether she is still on it, Nora can snooze the question for a day: on a phone the two answers stand one under the other, each the full width', async () => {
    await page.setViewportSize(onPhone);
    await openTask(page, gamma.slug, id, partners);
    await expect(question(page)).toBeVisible();
    await expect(await seen(snooze(page))).toBeVisible();
    const [yes, later] = [await stillOnIt(page).boundingBox(), await snooze(page).boundingBox()];
    expect(later?.x).toBe(yes?.x);
    expect(later?.width).toBe(yes?.width);
    expect((later?.y ?? 0) > (yes?.y ?? 0)).toBe(true);
    await expectNoAccessibilityViolations(page);
  });
  // A second tab, open on the same question before the snooze: it does not know of it yet.
  const stale = await page.context().newPage();
  await stale.setViewportSize(onPhone);
  await openTask(stale, gamma.slug, id, partners);
  await page.clock.install();
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 1000);
  await test.step('Snooze: the page says so', async () => {
    await snooze(page).click();
    await expect(closeUp(page.getByText('Snoozed for a day.'))).toBeVisible();
  });
  await page.clock.resume();
  await test.step('The question is gone, the page says until when the question is put off, and the keyboard is on that sentence', async () => {
    await expect(question(page)).toHaveCount(0);
    const { snoozedUntil } = await taskOf(gamma, id);
    const line = page.getByText('Snoozed.');
    await expect(await seen(line)).toHaveText(
      `Snoozed. No nudge about this task until ${when(snoozedUntil ?? '', zone)}.`,
    );
    await expect(line).toBeFocused();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('A second tab that still shows the question presses Snooze: refused, near the press, with what to do instead', async () => {
    await snooze(stale).click();
    const refused = stale.getByRole('alert');
    await expect(await seen(refused)).toHaveText(
      'You snoozed this once already. Answer with Yes, still on it.',
    );
    // Said where the question stood, above the hand-in, and not at the foot of the controls.
    const [said, handIn] = [
      await refused.boundingBox(),
      await stale.getByRole('heading', { name: 'Hand in your work' }).boundingBox(),
    ];
    expect((said?.y ?? 0) < (handIn?.y ?? 0)).toBe(true);
    await expectNoAccessibilityViolations(stale);
    await stale.close();
  });
  await test.step('Asked without the page, the server refuses a second snooze', async () => {
    const again = await gamma.send('POST', `${gamma.at}/tasks/${id}/snooze`, undefined, 409);
    expect(await again.json()).toEqual({ refused: 'snoozed' });
    await caption(page, 'Asked without the page: a second snooze is refused, 409');
  });
  await test.step('A day passes: she is asked again, and this time she can only answer', async () => {
    await daysPass(page, gamma, 1);
    await openTask(page, gamma.slug, id, partners);
    const onceAlready = question(page).getByText('You snoozed this once already.');
    await expect(await seen(onceAlready)).toBeVisible();
    await expect(closeUp(stillOnIt(page))).toBeVisible();
    await expect(snooze(page)).toHaveCount(0);
    expect((await toldTo(gamma)).filter(({ kind }) => kind === 'quiet')).toHaveLength(2);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The activity keeps nothing of a snooze: the question is the task’s, the answer hers', async () => {
    const activity = activitySchema.parse(
      await (await gamma.send('GET', `${gamma.at}/tasks/${id}/activity`)).json(),
    ).activity;
    expect(activity.map(({ kind }) => kind)).toEqual(['claimed']);
    await caption(page, 'Asked without the page: the activity holds the claim alone');
  });
  await test.step('On a computer and the narrowest phone the question reads the same, and nothing sticks out', async () => {
    for (const size of [desktop, narrowest]) {
      await page.setViewportSize(size);
      await openTask(page, gamma.slug, id, partners);
      await expect(question(page)).toContainText('You snoozed this once already.');
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 1280 and 320 wide the question reads the same', 'bottom');
  });
});
