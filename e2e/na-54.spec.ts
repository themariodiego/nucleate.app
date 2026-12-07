import { dateIn, startOfWeek, weekdayOf } from '@nucleate/shared';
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

/** Today as Gamma's calendar has it, and the row a day of that calendar stands in: "Mon". */
const today = () => dateIn(new Date(), copenhagen);
async function openWeek(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/week`);
  await expect(title(page, 'My week')).toBeVisible();
  await expect(goal(page)).toBeVisible();
}

/** A week passes in Gamma, for everything it holds: the local app's one way to see last week. */
async function weekPasses(page: Page, gamma: Gamma) {
  const sent = await page.request.post(`/api/demo/c/${gamma.slug}/days-pass`, {
    headers: { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` },
    data: { days: 7 },
  });
  expect(sent.status(), 'a week passes').toBe(204);
}

/** A task Greta publishes, Nora does and Greta approves, without the page: its XP is Nora's. */
async function taskDone(gamma: Gamma, name: string, size: 'small' | 'medium') {
  await gamma.signInAs('greta');
  const clear = { why: 'It matters.', done: 'It is done.' };
  const { id } = await gamma.task({ title: name, ...clear, state: 'open', size });
  await gamma.signInAs('nora');
  await gamma.send('POST', `${gamma.at}/tasks/${id}/claim`);
  const handIn = { note: 'Done, as asked.', links: ['https://example.com/proof'] };
  await gamma.send('POST', `${gamma.at}/tasks/${id}/submit`, handIn);
  await gamma.signInAs('greta');
  await gamma.send('POST', `${gamma.at}/tasks/${id}/approve`, {});
  await gamma.signInAs('nora');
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
  // What will be last week's: fifty minutes of focus and a medium task approved, 25 XP.
  await gamma.signInAs('nora');
  const then = weekdayOf(today());
  await recorded(page, gamma, { on: 'Plan the meetup', minutes: 50, done: 'Booked the room' });
  await taskDone(gamma, 'Book a room for the meetup', 'medium');
  await weekPasses(page, gamma);
  // And this week's: two sessions today, 25 and 65 minutes, and a small task approved, 10 XP.
  const now = today();
  await recorded(page, gamma, { on: 'Write the post', minutes: 25, done: 'Drafted it' });
  await recorded(page, gamma, { on: 'Write the post', minutes: 65, done: 'Posted it' });
  await taskDone(gamma, 'Thank the speaker', 'small');
  const [thisDay, lastDay] = [day(page, 'This week', weekdayOf(now)), day(page, 'Last week', then)];

  await test.step('Nora opens her week: today has her focus time, a task done and its 10 XP', async () => {
    await openWeek(page, gamma);
    await thisDay.scrollIntoViewIfNeeded();
    await expect(closeUp(thisDay)).toBeVisible();
    await expect(figures(thisDay)).toHaveText(['1 h 30 min', '1', '10']);
  });
  await test.step('This week is told day by day, from Monday to Sunday, with its total', async () => {
    await expect(week(page, 'This week').getByRole('rowheader')).toHaveText([
      ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      'Total',
    ]);
    await expect(closeUp(total(page, 'This week'))).toBeVisible();
    await expect(figures(total(page, 'This week'))).toHaveText(['1 h 30 min', '1', '10']);
    // The week it is: from Gamma's Monday to its Sunday, as the line over the table says.
    await expect(page.getByText(/^Mon \d+ \w+ to Sun \d+ \w+$/)).toHaveCount(2);
    expect(weekdayOf(startOfWeek(now))).toBe('Mon');
  });
  await test.step('Last week stands beside it: fifty minutes, a task done and its 25 XP, on the same weekday', async () => {
    await expect(closeUp(lastDay)).toBeVisible();
    await expect(figures(lastDay)).toHaveText(['50 min', '1', '25']);
    await expect(figures(total(page, 'Last week'))).toHaveText(['50 min', '1', '25']);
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
    await expect(closeUp(soFar(page))).toHaveText(/1 h 30 min\s*of 2 hours/);
  });
  await test.step('On a phone last week stands under this week, and nothing sticks out', async () => {
    const window = page.viewportSize();
    for (const size of sizes) {
      await page.setViewportSize(size);
      await lastDay.scrollIntoViewIfNeeded();
      await expect(figures(thisDay)).toHaveText(['1 h 30 min', '1', '10']);
      await expect(figures(lastDay)).toHaveText(['50 min', '1', '25']);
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
  await recorded(page, gamma, { ...kept, minutes: 50 });
  await recorded(page, gamma, { ...shared, minutes: 25, share: true });
  const weekday = weekdayOf(today());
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

  await test.step('Nora has focused 1 h 15 min today, in two sessions, against her goal of five hours', async () => {
    await openWeek(page, gamma);
    await expect(closeUp(soFar(page))).toHaveText(/1 h 15 min\s*of 5 hours/);
    await expect(figures(day(page, 'This week', weekday)).first()).toHaveText('1 h 15 min');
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
    const isWeek = ({ path }: { path: string }) => path.endsWith('/sessions/week');
    expect(sent.filter(isWeek).length).toBeGreaterThan(0);
    for (const answer of sent) {
      expect(answer.body, answer.path).not.toContain(kept.on);
      expect(answer.body, answer.path).not.toContain(kept.done);
      // A week is told at one address, the asker's own. Here it is Greta's: her goal of two
      // hours, and no focus time on any day.
      if (isWeek(answer)) {
        expect(answer.body).toContain('"goalHours":2');
        expect(answer.body).not.toMatch(/"focusMinutes":[1-9]/);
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
