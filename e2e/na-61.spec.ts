import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, closeUp } from './support/evidence';
import { stopClock, title } from './support/focus';
import { gammaWith, names, startingTasks } from './support/gamma';
import { holdAnswers } from './support/keyboard';
import { misfits } from './support/measure';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

// Story 9.2, "Set goals" (NA-61, R20): a member sets up to three goals for the season, chooses for
// each whether leads can see it (private by default), and links board tasks to a goal to see their
// linked tasks under it. Each test runs in its own Gamma chapter so state never bleeds across tests.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const narrowest = { width: 320, height: 568 };
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

async function gammaOf(page: Page) {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  await gamma.signInAs('nora');
  return gamma;
}

const test = base.extend<{ gamma: Gamma }>({
  gamma: [async ({ page }, use) => use(await gammaOf(page)), { timeout: 60_000 }],
});

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const field = (scope: Page | Locator, name: string) => scope.getByLabel(name, { exact: true });

const goalItem = (page: Page, heading: string) =>
  page
    .getByRole('list', { name: 'Your goals', exact: true })
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: heading, exact: true }) });

const sharedItem = (page: Page, heading: string) =>
  page
    .getByRole('list', { name: 'Shared by members', exact: true })
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name: heading, exact: true }) });

async function openGoals(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/growth/goals`);
  await expect(title(page, 'Season goals')).toBeVisible();
}

async function addGoalOnPage(
  page: Page,
  goalTitle: string,
  options?: { note?: string; shared?: boolean },
) {
  await field(page, 'Goal').fill(goalTitle);
  if (options?.note) await field(page, 'Notes (optional)').fill(options.note);
  if (options?.shared) await page.getByRole('radio', { name: 'Leads can see this' }).check();
  else await page.getByRole('radio', { name: 'Only you' }).check();
  const saved = page.waitForResponse(
    (res) => res.request().method() === 'POST' && res.url().endsWith('/goals') && res.ok(),
  );
  await button(page, 'Add goal').click();
  await saved;
}

test('AC1: I can write up to three goals for the season @phone', async ({ page, gamma }) => {
  await test.step('Growth leads to Season goals, empty at first', async () => {
    await page.goto(`/${gamma.slug}/growth`);
    await page.getByRole('link', { name: 'Set your season goals' }).click();
    await expect(title(page, 'Season goals')).toBeFocused();
    await expect(
      closeUp(
        page.getByText('No goals yet. Write up to three goals to guide your work this season.'),
      ),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Nora writes her first goal: “Lead a chapter workshop”', async () => {
    await stopClock(page);
    await addGoalOnPage(page, 'Lead a chapter workshop', {
      note: 'Build confidence speaking to biotech founders.',
    });
    await expect(closeUp(page.getByText('Goal added.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The first goal appears in her list (1 of 3)', async () => {
    const first = goalItem(page, 'Lead a chapter workshop');
    await expect(closeUp(first.getByRole('heading'))).toBeVisible();
    await expect(first).toContainText('Build confidence speaking to biotech founders.');
    await expect(page.getByText('1 of 3 goals', { exact: true })).toBeVisible();
  });

  await test.step('She adds a second and third goal, reaching the limit of three', async () => {
    await addGoalOnPage(page, 'Write two playbooks');
    await expect(goalItem(page, 'Write two playbooks')).toBeVisible();
    await addGoalOnPage(page, 'Grow sponsor outreach');
    await expect(goalItem(page, 'Grow sponsor outreach')).toBeVisible();
    const limitLine = page.getByText(
      'You have set all 3 goals for this season. Edit or remove one to make room.',
      { exact: true },
    );
    await limitLine.scrollIntoViewIfNeeded();
    await expect(closeUp(limitLine)).toBeVisible();
    await expect(page.getByText('3 of 3 goals', { exact: true })).toBeVisible();
    await expect(button(page, 'Add goal')).toHaveCount(0);
    // Focus must move cleanly to the limit notice when the form unmounts, never to document.body.
    expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
    // Server also refuses a fourth goal for the same season with 409 limit.
    const fourth = await gamma.send(
      'POST',
      `${gamma.at}/goals`,
      { id: randomUUID(), title: 'Fourth goal', note: '', sharedWithLeads: false },
      409,
    );
    expect(await fourth.json()).toEqual({ refused: 'limit' });
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Removing one goal asks for confirmation first', async () => {
    const second = goalItem(page, 'Write two playbooks');
    await second.scrollIntoViewIfNeeded();
    await button(second, 'Delete').click();
    const sheet = page.getByRole('dialog');
    await expect(closeUp(sheet.getByRole('heading', { name: 'Delete this goal?' }))).toBeVisible();
    await expect(button(sheet, 'Cancel')).toBeFocused();
  });

  await test.step('Confirming deletion frees a slot and keeps keyboard focus', async () => {
    const sheet = page.getByRole('dialog');
    const deleted = page.waitForResponse(
      (res) => res.request().method() === 'DELETE' && res.url().includes('/goals/') && res.ok(),
    );
    await button(sheet, 'Delete').click();
    await deleted;
    await expect(goalItem(page, 'Write two playbooks')).toHaveCount(0);
    await expect(page.getByText('2 of 3 goals', { exact: true })).toBeVisible();
    const addGoal = button(page, 'Add goal');
    await addGoal.scrollIntoViewIfNeeded();
    await expect(closeUp(addGoal)).toBeVisible();
    // Focus must move cleanly to a real element, never dropped onto document.body.
    expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
  });
});

test('AC2: For each goal I choose whether leads can see it @phone', async ({ page, gamma }) => {
  await test.step('Nora adds a private goal, visible only to her', async () => {
    await openGoals(page, gamma);
    await addGoalOnPage(page, 'Prepare for PhD applications', { shared: false });
    const privateLine = goalItem(page, 'Prepare for PhD applications').getByText(
      'Only you can see this.',
    );
    await privateLine.scrollIntoViewIfNeeded();
    await expect(closeUp(privateLine)).toBeVisible();
  });

  await test.step('She adds a second goal and shares it with leads', async () => {
    await addGoalOnPage(page, 'Lead the autumn summit', { shared: true });
    const sharedLine = goalItem(page, 'Lead the autumn summit').getByText('Leads can see this.');
    await sharedLine.scrollIntoViewIfNeeded();
    await expect(closeUp(sharedLine)).toBeVisible();
  });

  await test.step('Greta, a lead, sees only the shared goal and never the private one', async () => {
    await gamma.signInAs('greta');
    await openGoals(page, gamma);
    const shared = sharedItem(page, 'Lead the autumn summit');
    await shared.scrollIntoViewIfNeeded();
    await expect(closeUp(shared.getByRole('heading'))).toBeVisible();
    await expect(shared).toContainText(names.nora);
    await expect(page.getByText('Prepare for PhD applications')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Carl, a coordinator, sees neither of Nora’s goals', async () => {
    await gamma.signInAs('carl');
    await openGoals(page, gamma);
    await expect(page.getByRole('heading', { name: 'Shared by members' })).toHaveCount(0);
    await expect(page.getByText('Lead the autumn summit')).toHaveCount(0);
    await expect(page.getByText('Prepare for PhD applications')).toHaveCount(0);
    await expect(title(page, 'Season goals')).toBeVisible();
  });

  await test.step('Nora switches her shared goal back to private', async () => {
    await gamma.signInAs('nora');
    await openGoals(page, gamma);
    const shared = goalItem(page, 'Lead the autumn summit');
    const toggle = button(shared, 'Leads can see this');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    const patched = page.waitForResponse(
      (res) => res.request().method() === 'PATCH' && res.url().includes('/goals/') && res.ok(),
    );
    await toggle.click();
    await patched;
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    const privateLine = shared.getByText('Only you can see this.');
    await privateLine.scrollIntoViewIfNeeded();
    await expect(closeUp(privateLine)).toBeVisible();
  });

  await test.step('Greta no longer sees Nora’s goal in Shared by members', async () => {
    await gamma.signInAs('greta');
    await openGoals(page, gamma);
    await expect(page.getByText('Lead the autumn summit')).toHaveCount(0);
    const noneShared = page.getByText('No members have shared goals yet.');
    await noneShared.scrollIntoViewIfNeeded();
    await expect(closeUp(noneShared)).toBeVisible();
  });
});

test('AC3: I can link a task to a goal and see my linked tasks under it @phone', async ({
  page,
  gamma,
}) => {
  const firstTask = startingTasks[0] ?? 'Write a welcome post for new members';
  const secondTask = startingTasks[1] ?? 'Plan the first chapter meetup';

  await test.step('Nora writes a goal and links a chapter task to it', async () => {
    await openGoals(page, gamma);
    await addGoalOnPage(page, 'Host the welcome meetup');
    const goal = goalItem(page, 'Host the welcome meetup');
    await expect(goal).toContainText('No tasks linked yet.');
    await goal
      .getByLabel(`Link a task to Host the welcome meetup`)
      .selectOption({ label: firstTask });
    await stopClock(page);
    await button(goal, 'Link task').click();
    await expect(closeUp(page.getByText('Task linked.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('Her linked task appears under the goal with its link and state', async () => {
    const goal = goalItem(page, 'Host the welcome meetup');
    const link = goal.getByRole('link', { name: firstTask, exact: true });
    await link.scrollIntoViewIfNeeded();
    await expect(closeUp(link)).toBeVisible();
    await expect(goal).toContainText('Open');
    await expectNoAccessibilityViolations(page);
  });

  await test.step('From another task’s page, she links it to her goal too', async () => {
    const board = await gamma.kept();
    const task = board.tasks.find((one) => one.title === secondTask);
    if (!task) throw new Error('Missing starting task');
    await page.goto(`/${gamma.slug}/task/${task.id}`);
    await expect(title(page, secondTask)).toBeVisible();
    const goalChip = button(page, 'Host the welcome meetup');
    await goalChip.scrollIntoViewIfNeeded();
    await expect(goalChip).toHaveAttribute('aria-pressed', 'false');
    const linked = page.waitForResponse(
      (res) => res.request().method() === 'POST' && res.url().endsWith('/tasks') && res.ok(),
    );
    await goalChip.click();
    await linked;
    await expect(closeUp(goalChip)).toHaveAttribute('aria-pressed', 'true');
  });

  await test.step('Back on Season goals, both linked tasks stand under the goal', async () => {
    await openGoals(page, gamma);
    const goal = goalItem(page, 'Host the welcome meetup');
    await expect(goal.getByRole('link', { name: firstTask, exact: true })).toBeVisible();
    const secondLink = goal.getByRole('link', { name: secondTask, exact: true });
    await secondLink.scrollIntoViewIfNeeded();
    await expect(closeUp(secondLink)).toBeVisible();
  });

  await test.step('Unlinking a task removes it from the goal and keeps keyboard focus', async () => {
    const goal = goalItem(page, 'Host the welcome meetup');
    const unlinked = page.waitForResponse(
      (res) => res.request().method() === 'DELETE' && res.url().includes('/tasks/') && res.ok(),
    );
    await button(goal, `Unlink ${firstTask}`).click();
    await unlinked;
    await expect(goal.getByRole('link', { name: firstTask, exact: true })).toHaveCount(0);
    const secondLink = goal.getByRole('link', { name: secondTask, exact: true });
    await secondLink.scrollIntoViewIfNeeded();
    await expect(closeUp(secondLink)).toBeVisible();
    expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
  });
});

test('Private goals hide while the tab is away, restore for the same member, and clear on switch', async ({
  page,
  gamma,
}) => {
  await openGoals(page, gamma);
  await addGoalOnPage(page, 'Keep my secret study plan', { shared: false });
  await expect(goalItem(page, 'Keep my secret study plan')).toBeVisible();

  // Same member returning: hidden while away and while verification is held, then restored.
  await returnToMemberTab(page, {
    url: `**/api/c/${gamma.slug}/goals`,
    covered: async () => {
      await expect(page.getByText('Keep my secret study plan')).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(goalItem(page, 'Keep my secret study plan')).toBeVisible();
    },
  });

  // Account switch in another tab: Nora's private goal stays absent and Greta's view loads.
  await returnToMemberTab(page, {
    url: `**/api/c/${gamma.slug}/goals`,
    switchAccount: async () => {
      await gamma.signInAs('greta');
    },
    covered: async () => {
      await expect(page.getByText('Keep my secret study plan')).toHaveCount(0);
    },
    afterRelease: async () => {
      await expect(page.getByText('Keep my secret study plan')).toHaveCount(0);
      await expect(title(page, 'Your sign-in changed.')).toBeVisible();
    },
  });
});

test('Optimistic visibility change rolls back on failure, and 404 write refusal shows notSaved without dropping the chapter', async ({
  page,
  gamma,
}) => {
  await openGoals(page, gamma);
  await addGoalOnPage(page, 'Build founder network', { shared: false });
  const goal = goalItem(page, 'Build founder network');
  const toggle = button(goal, 'Leads can see this');

  // Hold the PATCH and fail it: UI flips optimistically, then rolls back cleanly with toast.
  const held = await holdMemberResponse(page, `**/api/c/${gamma.slug}/goals/*`, 'PATCH', {
    refuseBeforeCommit: 500,
  });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await held.held;
  await stopClock(page);
  held.release();
  await expect(page.getByText('Not saved. Try again.', { exact: true })).toBeVisible();
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.clock.resume();
  await held.remove();

  // Object-scoped 404 on write (e.g. deleted in another tab) shows notSaved and refreshes — never drops chapter.
  const missing = await holdMemberResponse(page, `**/api/c/${gamma.slug}/goals/*`, 'PATCH', {
    refuseBeforeCommit: 404,
  });
  await stopClock(page);
  await toggle.click();
  await missing.held;
  missing.release();
  await expect(page.getByText('Not saved. Try again.', { exact: true })).toBeVisible();
  await expect(title(page, 'Season goals')).toBeVisible();
  await page.clock.resume();
  await missing.remove();

  // Inline edit Escape and Save both restore focus cleanly to the goal heading.
  const goalRow = page
    .getByRole('list', { name: 'Your goals', exact: true })
    .getByRole('listitem')
    .first();
  await button(goalRow, 'Edit').click();
  await expect(field(goalRow, 'Goal')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(goalRow.getByRole('heading', { name: 'Build founder network' })).toBeFocused();
  await button(goalRow, 'Edit').click();
  await field(goalRow, 'Goal').fill('Build founder network fast');
  const savedEdit = page.waitForResponse(
    (res) => res.request().method() === 'PATCH' && res.url().includes('/goals/') && res.ok(),
  );
  await button(goalRow, 'Save').click();
  await savedEdit;
  await expect(goalItem(page, 'Build founder network fast').getByRole('heading')).toBeFocused();

  // Failing 3rd-goal submit rolls back without losing typed draft text or dropping focus.
  await addGoalOnPage(page, 'Second season goal');
  await field(page, 'Goal').fill('Third draft goal');
  await field(page, 'Notes (optional)').fill('Keep these words on failure.');
  const thirdFail = await holdMemberResponse(page, `**/api/c/${gamma.slug}/goals`, 'POST', {
    refuseBeforeCommit: 500,
  });
  await stopClock(page);
  await button(page, 'Add goal').click();
  await thirdFail.held;
  thirdFail.release();
  await expect(page.getByText('Not saved. Try again.', { exact: true })).toBeVisible();
  await expect(field(page, 'Goal')).toHaveValue('Third draft goal');
  await expect(field(page, 'Notes (optional)')).toHaveValue('Keep these words on failure.');
  expect(await page.evaluate(() => document.activeElement !== document.body)).toBe(true);
  await page.clock.resume();
  await thirdFail.remove();
});

test('Long goal titles wrap cleanly at 320, 390 and 1440, and error state keeps h1 and Try again @phone', async ({
  page,
  gamma,
}) => {
  const longTitle = 'KonstantinopoulouLeadershipAndPartnershipsWorkshopGoal'.padEnd(120, 'x');
  await gamma.send('POST', `${gamma.at}/goals`, {
    id: randomUUID(),
    title: longTitle,
    note: 'A detailed note that wraps calmly across lines without pushing any button off screen.',
    sharedWithLeads: false,
  });

  const board = await gamma.kept();
  const task = board.tasks[0];
  if (!task) throw new Error('Missing starting task');

  for (const size of [narrowest, phone, desktop]) {
    await page.setViewportSize(size);
    await openGoals(page, gamma);
    await expect(goalItem(page, longTitle)).toBeVisible();
    expect(await misfits(page), `${size.width} wide on goals`).toEqual([]);

    await page.goto(`/${gamma.slug}/task/${task.id}`);
    await expect(button(page, longTitle)).toBeVisible();
    expect(await misfits(page), `${size.width} wide on task`).toEqual([]);
  }

  // Error state keeps the h1 landmark and recovers on Try again.
  const held = await holdAnswers(page, `**/api/c/${gamma.slug}/goals`);
  await page.goto('about:blank');
  await page.goto(`/${gamma.slug}/growth/goals`);
  await held.requested;
  held.answer(false);
  await expect(title(page, 'Season goals')).toBeVisible();
  await expect(page.getByText('Goals could not be loaded.')).toBeVisible();
  await page.unroute(`**/api/c/${gamma.slug}/goals`);
  await button(page, 'Try again').click();
  await expect(goalItem(page, longTitle)).toBeVisible();
});
