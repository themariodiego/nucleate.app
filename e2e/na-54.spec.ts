import {
  addDays,
  dateIn,
  dayWithoutYear,
  startOfWeek,
  taskSchema,
  weekdayOf,
} from '@nucleate/shared';
import { homeSnapshotSchema } from '@nucleate/shared/home';
import { focusXpOf, xpHistorySchema } from '@nucleate/shared/xp-history';
import { expect, type Locator, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { recorded, stopClock, title } from './support/focus';
import { copenhagen, gammaWith } from './support/gamma';
import { misfits } from './support/measure';

// Story 7.4, "See my week": a member's own goal, and this week and the last day by day. Gamma is
// on Copenhagen's clock with weeks from Monday. A browser test never moves the server's clock:
// what is to be last week's is made today and then a week passes for the whole chapter, through
// the local app's own route (`days-pass`). The exact edges of a day and of a week are a Worker
// test's, with the clock in hand (`apps/worker/src/api/week.test.ts`).
//
// These tests run at any minute of any day. So nothing here expects "today's row": a session
// counts on the day it started, which half an hour after midnight was yesterday, and on a Monday
// was last week. Each test keeps what Nora did with the moment it counts at (`Did`), and holds
// every row of both weeks against that by the page's own rule (`expectWeek`).

const narrowest = { width: 320, height: 568 };
const sizes = [{ width: phone.viewport.width, height: phone.viewport.height }, narrowest];
type Gamma = Awaited<ReturnType<typeof gammaWith>>;

/** The member's own goal, on their week. */
const goal = (page: Page) => page.getByLabel('Weekly focus goal');
/** How far the member is this week: their focus time, and the goal it is held against. */
const soFar = (page: Page) => page.getByRole('group', { name: 'Focus time this week' });
const week = (page: Page, which: 'This week' | 'Last week') =>
  page.getByRole('table', { name: which });
/** One day of a week, by the first letters of its weekday: its focus time, tasks done and XP. */
const day = (page: Page, which: 'This week' | 'Last week', weekday: string) =>
  week(page, which).getByRole('row', { name: new RegExp(`^${weekday}\\b`) });
const total = (page: Page, which: 'This week' | 'Last week') =>
  week(page, which).getByRole('row', { name: /^Total\b/ });
const figures = (row: Locator) => row.getByRole('cell');

/** Today as Gamma's calendar has it. */
const today = () => dateIn(new Date(), copenhagen);
/**
 * Opens the member's week, and answers the day of Gamma's calendar it was read on. The server
 * read its clock between two readings of this machine's: had midnight struck between them, the
 * page is opened again, so that the day is known.
 */
async function openWeek(page: Page, gamma: Gamma): Promise<string> {
  const before = today();
  await page.goto(`/${gamma.slug}/week`);
  await expect(title(page, 'My week')).toBeVisible();
  await expect(goal(page)).toBeVisible();
  return today() === before ? before : openWeek(page, gamma);
}

/** Something Nora did, with a moment of the day it counts on, and what it adds to that day. */
interface Did {
  at: number;
  focus?: number;
  tasks?: number;
  xp?: number;
}
const sevenDays = 7 * 24 * 60 * 60_000;
const onDay = ({ at }: Did) => dateIn(new Date(at), copenhagen);
/** The focus times these tests come to, each as a row of the week must say it. */
const time: Record<number, string> = {
  ...{ 0: '0 min', 25: '25 min', 50: '50 min', 65: '1 h 5 min' },
  ...{ 75: '1 h 15 min', 90: '1 h 30 min', 115: '1 h 55 min' },
};
/** What some days come to by the page's rule: their focus time, tasks done and XP. */
function figuresOf(did: Did[], dates: string[]) {
  const theirs = did.filter((one) => dates.includes(onDay(one)));
  const sum = (pick: (one: Did) => number | undefined) =>
    theirs.reduce((all, one) => all + (pick(one) ?? 0), 0);
  const said = time[sum(({ focus }) => focus)];
  if (said === undefined) throw new Error('A focus time this spec has no words for.');
  return [said, String(sum(({ tasks }) => tasks)), String(sum(({ xp }) => xp))];
}
const daysFrom = (first: string) => Array.from({ length: 7 }, (_, more) => addDays(first, more));

/**
 * Holds one week of the page against what was done: the dates it runs between, as the line over
 * its table says them, every day's row, where a day that has not come has no figures, and the
 * total. `now` is the day the page was read on.
 */
async function expectWeek(page: Page, which: 'This week' | 'Last week', did: Did[], now: string) {
  const dates = daysFrom(addDays(startOfWeek(now), which === 'This week' ? 0 : -7));
  const [first = '', last = ''] = [dates.at(0), dates.at(-1)];
  await expect(week(page, which)).toHaveAccessibleDescription(
    `${dayWithoutYear(first)} to ${dayWithoutYear(last)}`,
  );
  for (const date of dates) {
    const row = figures(day(page, which, weekdayOf(date)));
    await expect(row, date).toHaveText(date > now ? [''] : figuresOf(did, [date]));
  }
  await expect(figures(total(page, which))).toHaveText(figuresOf(did, dates));
}

/** The row of the day something counts on, in whichever week the page has it, if it has it. */
function rowOf(page: Page, one: Did, now: string) {
  const [date, monday] = [onDay(one), startOfWeek(now)];
  if (date >= monday) return day(page, 'This week', weekdayOf(date));
  return date >= addDays(monday, -7) ? day(page, 'Last week', weekdayOf(date)) : undefined;
}

/** Brings a day's row into view and names it for the film, where the page has that day. */
async function shown(row: Locator | undefined) {
  await row?.scrollIntoViewIfNeeded();
  if (row) await expect(closeUp(row)).toBeVisible();
}

/** The focus time of this week as the page says it over the goal it is held against. */
const heldAgainst = (did: Did[], now: string, hours: number) =>
  new RegExp(
    `this week\\s*${figuresOf(did, daysFrom(startOfWeek(now)))[0] ?? ''}\\s*of ${hours} hours\\.`,
  );

/** A week passes in Gamma, for everything it holds: the local app's one way to see last week. */
async function weekPasses(page: Page, gamma: Gamma) {
  const sent = await page.request.post(`/api/demo/c/${gamma.slug}/days-pass`, {
    headers: { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` },
    data: { days: 7 },
  });
  expect(sent.status(), 'a week passes').toBe(204);
}

/**
 * What the sessions of whoever is signed in earned, oldest first (story 8.1; this spec was written
 * when focus time earned nothing): an entry of their own XP history for each session, at the
 * moment of its award, which is the day its XP counts on, as a task's does. `minutes` are the
 * sessions' lengths in the order recorded. Each amount is held to the day's rule, one XP for every
 * ten minutes of the sessions that ended on that day and six a day at most, by the day the entry
 * itself tells: a session that ended after midnight earned for the new day.
 */
async function focusXp(gamma: Gamma, minutes: number[]): Promise<Did[]> {
  const told = await gamma.send('GET', `${gamma.at}/xp`);
  const earned = xpHistorySchema
    .parse(await told.json())
    .entries.filter(({ kind }) => kind === 'focus')
    .reverse();
  expect(earned).toHaveLength(minutes.length);
  const thatDay = new Map<string, number>();
  return earned.map(({ at, xp }, session) => {
    const one = { at: Date.parse(at), xp };
    const before = thatDay.get(onDay(one)) ?? 0;
    const after = before + (minutes[session] ?? 0);
    thatDay.set(onDay(one), after);
    expect(xp, `session ${session + 1}`).toBe(focusXpOf(after) - focusXpOf(before));
    return one;
  });
}

/**
 * A task Greta publishes, Nora does and Greta approves, without the page: its XP is Nora's.
 * Answers the moment of the approval, as the task itself tells it: the day it counts on.
 */
async function taskDone(gamma: Gamma, name: string, size: 'small' | 'medium'): Promise<number> {
  await gamma.signInAs('greta');
  const clear = { why: 'It matters.', done: 'It is done.' };
  const { id } = await gamma.task({ title: name, ...clear, state: 'open', size });
  await gamma.signInAs('nora');
  await gamma.send('POST', `${gamma.at}/tasks/${id}/claim`);
  const handIn = { note: 'Done, as asked.', links: ['https://example.com/proof'] };
  await gamma.send('POST', `${gamma.at}/tasks/${id}/submit`, handIn);
  await gamma.signInAs('greta');
  const approved = await gamma.send('POST', `${gamma.at}/tasks/${id}/approve`, {});
  await gamma.signInAs('nora');
  return Date.parse(taskSchema.parse(await approved.json()).approved?.at ?? '');
}

test('AC1: I can set a weekly focus goal in hours for myself; it starts at two @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  await gamma.signInAs('nora');

  await test.step('Nora opens Focus, and from there her week', async () => {
    await page.goto(`/${gamma.slug}/focus`);
    await page.getByRole('link', { name: 'My week' }).click();
    await expect(title(page, 'My week')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/week$`));
  });
  await test.step('Her weekly focus goal starts at two hours, and she has not focused yet', async () => {
    await expect(closeUp(goal(page))).toHaveValue('2');
    await expect(goal(page).locator('option:checked')).toHaveText('2 hours');
    await expect(soFar(page)).toHaveText(/0 min\s*of 2 hours/);
    await expect(
      page.getByText('Your sessions, finished tasks and XP will appear here, day by day.'),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She sets her goal to five hours: it is saved', async () => {
    await stopClock(page);
    await goal(page).selectOption({ label: '5 hours' });
    await expect(closeUp(page.getByText('Goal saved.'))).toBeVisible();
    await expect(goal(page)).toHaveValue('5');
  });
  await page.clock.resume();
  await test.step('Her week is held against the goal she set: five hours', async () => {
    await expect(closeUp(soFar(page))).toHaveText(/0 min\s*of 5 hours/);
  });
  await test.step('She reloads the page: her goal is still five hours', async () => {
    await page.reload();
    await expect(closeUp(goal(page))).toHaveValue('5');
    await expect(soFar(page)).toHaveText(/of 5 hours/);
  });
  await test.step('On a phone the goal and the week fit, and nothing sticks out', async () => {
    const window = page.viewportSize();
    for (const size of sizes) {
      await page.setViewportSize(size);
      await expect(goal(page)).toHaveValue('5');
      expect(await misfits(page), `${size.width} wide`).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 390 and 320 wide her week reads the same', 'bottom');
    if (window) await page.setViewportSize(window);
  });
  await test.step('Carl opens his own week: his goal is his own, and starts at two hours', async () => {
    await gamma.signInAs('carl');
    await openWeek(page, gamma);
    await expect(closeUp(goal(page))).toHaveValue('2');
    await expect(soFar(page)).toHaveText(/of 2 hours/);
  });
});

test('AC2: I see this week day by day with focus time, tasks done and XP, and last week beside it @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  // What will be a week old: fifty minutes of focus and a medium task approved, 25 XP.
  const did: Did[] = [];
  const planned = { on: 'Plan the meetup', minutes: 50, done: 'Booked it' };
  did.push({ at: await recorded(page, gamma, planned), focus: 50 });
  const aWeekAgo = { at: await taskDone(gamma, 'Book a room', 'medium'), tasks: 1, xp: 25 };
  did.push(aWeekAgo);
  await weekPasses(page, gamma);
  for (const one of did) one.at -= sevenDays;
  // And what is new: two sessions, 25 and 65 minutes, and a small task approved, 10 XP.
  did.push({
    at: await recorded(page, gamma, { on: 'Write the post', minutes: 25, done: 'Drafted it' }),
    focus: 25,
  });
  did.push({
    at: await recorded(page, gamma, { on: 'Write the post', minutes: 65, done: 'Posted it' }),
    focus: 65,
  });
  const justNow = { at: await taskDone(gamma, 'Thank the speaker', 'small'), tasks: 1, xp: 10 };
  did.push(justNow);
  // Since story 8.1 her three sessions earned XP too, each on the day it ended: 5 a week ago,
  // and 6 for the 90 minutes since, where both of those ended on one day.
  did.push(...(await focusXp(gamma, [50, 25, 65])));
  let now = '';

  await test.step('Nora opens her week: the day she finished a task has it, with its 10 XP in the day’s XP', async () => {
    now = await openWeek(page, gamma);
    await shown(rowOf(page, justNow, now));
    await expectWeek(page, 'This week', did, now);
  });
  await test.step('This week is told day by day, from Monday to Sunday, with its total', async () => {
    await expect(week(page, 'This week').getByRole('rowheader')).toHaveText([
      ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      'Total',
    ]);
    await expect(closeUp(total(page, 'This week'))).toBeVisible();
  });
  await test.step('Last week stands beside it, day by day: what she did a week ago is on its day, with its XP', async () => {
    await shown(rowOf(page, aWeekAgo, now));
    await expectWeek(page, 'Last week', did, now);
    // Beside it: on a computer the two weeks stand side by side, at one height. On a phone,
    // which has no room for two, last week stands right under this week.
    const [one, other] = [
      await week(page, 'This week').boundingBox(),
      await week(page, 'Last week').boundingBox(),
    ];
    if (!one || !other) throw new Error('A week is not drawn.');
    if ((page.viewportSize()?.width ?? 0) >= 1024) {
      expect(other.y).toBe(one.y);
      expect(other.x).toBeGreaterThanOrEqual(one.x + one.width);
    } else {
      expect(other.x).toBe(one.x);
      expect(other.y).toBeGreaterThanOrEqual(one.y + one.height);
    }
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Her focus time this week is held against her goal of two hours', async () => {
    await soFar(page).scrollIntoViewIfNeeded();
    await expect(closeUp(soFar(page))).toHaveText(heldAgainst(did, now, 2));
  });
  await test.step('On a phone last week stands under this week, and nothing sticks out', async () => {
    const window = page.viewportSize();
    for (const size of sizes) {
      await page.setViewportSize(size);
      await week(page, 'Last week').scrollIntoViewIfNeeded();
      await expectWeek(page, 'This week', did, now);
      await expectWeek(page, 'Last week', did, now);
      expect(await misfits(page), `${size.width} wide`).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 390 and 320 wide both weeks are read whole', 'bottom');
    if (window) await page.setViewportSize(window);
  });
});

test('AC3: only I can see my focus time, unless I share a session @phone', async ({ page, as }) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const kept = { on: 'Draft the partner email', done: 'Wrote to three partners' };
  const shared = { on: 'Plan the meetup', done: 'Booked the room' };
  await gamma.send('PUT', `${gamma.at}/sessions/goal`, { hours: 5 });
  const did: Did[] = [];
  did.push({ at: await recorded(page, gamma, { ...kept, minutes: 50 }), focus: 50 });
  const last = { ...shared, minutes: 25, share: true };
  did.push({ at: await recorded(page, gamma, last), focus: 25 });
  // Since story 8.1 both sessions earned XP, on the day each ended: her own, in her own week.
  did.push(...(await focusXp(gamma, [50, 25])));
  // Everything the server sends this browser about the chapter from here on, with its address.
  const sent: { path: string; body: string }[] = [];
  page.on('response', (answer) => {
    const { pathname } = new URL(answer.url());
    if (!pathname.startsWith('/api/c/')) return;
    void answer.text().then(
      (body) => sent.push({ path: pathname, body }),
      () => undefined,
    );
  });

  await test.step('Nora’s own week has the time of both her sessions, 1 h 15 min, and her goal of five hours', async () => {
    const now = await openWeek(page, gamma);
    await expect(closeUp(soFar(page))).toHaveText(heldAgainst(did, now, 5));
    await expectWeek(page, 'This week', did, now);
    await expectWeek(page, 'Last week', did, now);
    await expect(
      page.getByText('Only you see your goal and your focus time.', { exact: false }),
    ).toBeVisible();
  });
  sent.length = 0;
  await test.step('Greta, a lead, opens her own week: it is hers, with nothing of Nora’s in it', async () => {
    await gamma.signInAs('greta');
    await openWeek(page, gamma);
    await expect(closeUp(soFar(page))).toHaveText(/0 min\s*of 2 hours/);
    await expect(goal(page)).toHaveValue('2');
    await expect(week(page, 'This week')).toHaveCount(0);
  });
  await test.step('On Nora’s page among the people, Greta is told no focus time and no goal', async () => {
    await page.goto(`/${gamma.slug}/people`);
    await page.getByRole('link', { name: 'Nora Example' }).click();
    await expect(closeUp(title(page, 'Nora Example'))).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(/\d+ (min|h|hours?|minutes?)\b/);
    await expect(page.getByRole('main')).not.toContainText(kept.on);
  });
  await test.step('The feed tells Greta of the one session Nora shared, and not of the other', async () => {
    await page.goto(`/${gamma.slug}/home`);
    const entry = page.getByText(`Nora Example shared a session “${shared.done}”.`);
    await entry.scrollIntoViewIfNeeded();
    await expect(closeUp(entry)).toBeVisible();
    await expect(page.getByText(kept.done)).toHaveCount(0);
  });
  await test.step('Opened, it shows that session’s 25 minutes: not the 50 Nora kept to herself', async () => {
    await page.getByRole('link', { name: shared.done }).click();
    await expect(closeUp(page.getByText(`25 minutes on “${shared.on}”.`))).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(/50 min|1 h 15|75 min/);
  });
  await test.step('In all the server sent Greta there is nothing of the session Nora kept, her goal or her week', async () => {
    await page.goto(`/${gamma.slug}/focus`);
    await expect(page.getByRole('heading', { level: 2, name: 'Working now' })).toBeVisible();
    const isWeek = ({ path }: { path: string }) => path === `${gamma.at}/sessions/week`;
    const isHome = ({ path }: { path: string }) => path === `${gamma.at}/home`;
    expect(sent.filter(isWeek).length).toBeGreaterThan(0);
    expect(sent.filter(isHome).length).toBeGreaterThan(0);
    for (const answer of sent) {
      expect(answer.body, answer.path).not.toContain(kept.on);
      expect(answer.body, answer.path).not.toContain(kept.done);
      // A week is told only at the asker's own week and Home summary. Here both are Greta's: her
      // goal of two hours, and no focus time on any day.
      if (isWeek(answer) || isHome(answer)) {
        expect(answer.body, answer.path).toContain('"goalHours":2');
        expect(answer.body, answer.path).not.toMatch(/"goalHours":(?!2\b)/);
        expect(answer.body, answer.path).not.toMatch(/"focusMinutes":[1-9]/);
        if (isHome(answer)) {
          const home = homeSnapshotSchema.parse(JSON.parse(answer.body));
          expect(home.week.goalHours).toBe(2);
          expect(home.week.focusMinutes).toBe(0);
          expect(home.session).toBeNull();
        }
      } else expect(answer.body, answer.path).not.toMatch(/goalHours|focusMinutes/);
    }
    await caption(
      page,
      `${sent.length} answers the server sent Greta: none tells Nora’s time, goal or week`,
    );
  });
  await test.step('Somebody of another chapter who opens the address of this week finds no chapter there', async () => {
    await as('beta.lead');
    const asked = await page.request.get(`${gamma.at}/sessions/week`);
    expect(asked.status()).toBe(404);
    await page.goto(`/${gamma.slug}/week`);
    await expect(closeUp(title(page, 'There is no chapter here for you'))).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/Nora|Gamma|min\b/);
  });
});

test('A goal that could not be saved gives way to the one that is kept, and a week that could not be loaded is asked for again @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  await openWeek(page, gamma);

  // The server does not answer: her choice is not kept, and she is told so where she chose.
  await page.route('**/sessions/goal', (route) => route.abort());
  await goal(page).focus();
  await goal(page).selectOption({ label: '6 hours' });
  await expect(page.getByText('Your goal was not saved.')).toBeVisible();
  await expect(goal(page)).toHaveValue('2');
  await expect(soFar(page)).toHaveText(/of 2 hours/);
  await expect(goal(page)).toBeFocused();
  // Chosen again once the server answers, it is saved; of two quick choices the last is kept.
  await page.unroute('**/sessions/goal');
  await goal(page).selectOption({ label: '6 hours' });
  await goal(page).selectOption({ label: '3 hours' });
  await expect(page.getByText('Goal saved.')).toBeVisible();
  await expect(goal(page)).toHaveValue('3');
  await expect(goal(page)).toBeFocused();
  await page.reload();
  await expect(goal(page)).toHaveValue('3');

  // A week that cannot be loaded says so under the page's title, and Try again brings it.
  await page.route('**/sessions/week', (route) => route.abort());
  await page.reload();
  await expect(page.getByText('Your week could not be loaded.')).toBeVisible();
  await expect(title(page, 'My week')).toBeVisible();
  await expectNoAccessibilityViolations(page);
  await page.unroute('**/sessions/week');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(goal(page)).toHaveValue('3');
});
