import { randomUUID } from 'node:crypto';
import { addDays, dateIn, meSchema, taskSchema, teamsSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, closeUp } from './support/evidence';
import { recorded, title } from './support/focus';
import { gammaWith, welcomePlaybook, type Who } from './support/gamma';
import { holdAnswers } from './support/keyboard';
import { misfits } from './support/measure';
import { wrapWorkshop } from './support/wrap-workshop';

// Story 8.3, "See my level, streak and milestones": a member's own progress, on their profile,
// under what others see of them. Each test makes a Gamma of its own. Its people earn XP by what
// earns it, and quickly by a lead's correction. A browser test never moves the server's clock:
// weeks pass by letting days pass for the whole chapter, seven at a time, on UTC's calendar with
// its weeks starting three days before today, so that every week boundary stands days away from
// the test, at any hour of any weekday. Nobody else is told any of it: a Worker test compares what
// a lead and another member read before and after a member's focus time
// (`apps/worker/src/api/progress.test.ts`).

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const seedToken = { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` };
const narrowest = { width: 320, height: 568 };
const desktop = { width: 1440, height: 900 };

/** Who is signed in, by their id in Gamma. */
const idOf = async (gamma: Gamma) =>
  meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member.id;

/** XP Greta gives or takes, without the page, as her correction page would. */
async function corrected(gamma: Gamma, member: string, xp: number) {
  await gamma.signInAs('greta');
  const reason = xp > 0 ? 'Ran the stand at the fair' : 'Counted twice';
  await gamma.send('PUT', `${gamma.at}/people/${member}/xp-corrections/${randomUUID()}`, {
    xp,
    reason,
  });
}

/**
 * A task Greta publishes and somebody does and hands in, without the page; `approve` is Greta's
 * approval. The page is left as the member.
 */
async function handedIn(gamma: Gamma, who: Who, name: string) {
  await gamma.signInAs('greta');
  const clear = { why: 'It matters.', done: 'It is done.' };
  const { id } = await gamma.task({ title: name, ...clear, state: 'open', size: 'small' });
  await gamma.signInAs(who);
  await gamma.send('POST', `${gamma.at}/tasks/${id}/claim`);
  const work = { note: 'Done, as asked.', links: ['https://example.com/proof'] };
  await gamma.send('POST', `${gamma.at}/tasks/${id}/submit`, work);
  return async () => {
    await gamma.signInAs('greta');
    taskSchema.parse(
      await (await gamma.send('POST', `${gamma.at}/tasks/${id}/approve`, {})).json(),
    );
    await gamma.signInAs(who);
  };
}

/** Lets days pass for the whole of Gamma: every moment it keeps moves back by as much. */
async function daysPass(page: Page, gamma: Gamma, days: number) {
  const sent = await page.request.post(`/api/demo/c/${gamma.slug}/days-pass`, {
    headers: seedToken,
    data: { days },
  });
  expect(sent.status(), `${days} days pass`).toBe(204);
}

/**
 * Puts Gamma on UTC's calendar, where every day is 24 hours, with its weeks starting on the day
 * three days before today: the week's ends stand three days and more from now either way.
 */
async function weeksFarFromNow(gamma: Gamma) {
  const day = addDays(dateIn(new Date(), 'UTC'), -3);
  const weekStart = new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' })
    .format(new Date(`${day}T12:00:00Z`))
    .toLowerCase();
  await gamma.signInAs('greta');
  await gamma.send('PATCH', `${gamma.at}/settings`, { timeZone: 'UTC', weekStart });
}

/** The progress card's parts, by the names a screen reader says. */
const level = (page: Page) => page.getByRole('group', { name: 'Level', exact: true });
const streak = (page: Page) => page.getByRole('group', { name: 'Streak', exact: true });
const milestones = (page: Page) =>
  page.getByRole('list', { name: 'Milestones', exact: true }).getByRole('listitem');
const progressCard = (page: Page) =>
  page
    .getByRole('heading', { name: 'Your progress' })
    .locator('xpath=ancestor::div[contains(@class, "rounded-card")][1]');

/** Opens the member's profile, and brings their progress into the window once it is there. */
async function openProgress(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/profile`);
  await expect(title(page, 'Your profile')).toBeVisible();
  await expect(level(page)).toBeVisible();
  await level(page).scrollIntoViewIfNeeded();
}

/**
 * What a part says, as a person reads it: its words one after another, each of several things as
 * one line.
 */
async function reads(thing: Locator, words: string | string[]) {
  const read = () =>
    thing.evaluateAll((all) =>
      all.map((one) => {
        const parts: string[] = [];
        const walker = document.createTreeWalker(one, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) parts.push(walker.currentNode.textContent ?? '');
        return parts.join(' ').replace(/\s+/g, ' ').trim();
      }),
    );
  if (Array.isArray(words)) await expect.poll(read).toEqual(words);
  else await expect.poll(async () => (await read()).join(' | ')).toBe(words);
}

/** Gamma with Carl, a member, and his id. The page is Carl's. */
async function carlsGamma(page: Page) {
  const gamma = await gammaWith(page, { carl: 'member' });
  await gamma.signInAs('carl');
  const carl = await idOf(gamma);
  return { gamma, carl };
}

/**
 * AC3's start, made without the page: Gamma with a workshop that has ended, which Nora owns and
 * in which Carl held two crew roles; Carl a coordinator, who may publish playbooks, on a team;
 * Connecting Claude left out of the first steps, so that the welcome playbook is all that is left
 * of his; and three tasks he has handed in. Some fifty requests, none of them the criterion: a
 * fixture with time of its own (`docs/TEST_STRATEGY.md`, section 2).
 */
async function carlsStart(page: Page) {
  const gamma = await wrapWorkshop(page, 'ended');
  const owner = await idOf(gamma);
  await gamma.signInAs('greta');
  const manage = `${gamma.at}/onboarding/manage`;
  const { steps } = (await (await gamma.send('GET', manage)).json()) as {
    steps: { id: string; title: string }[];
  };
  const claude = steps.find(({ title }) => title === 'Connect Claude')?.id;
  await gamma.send('PATCH', manage, { kind: 'include', id: claude, enabled: false });
  const [team] = teamsSchema.parse(
    await (await gamma.send('GET', `${gamma.at}/teams`)).json(),
  ).teams;
  await gamma.signInAs('carl');
  const carl = await idOf(gamma);
  await gamma.signInAs('greta');
  await gamma.send('POST', `${gamma.at}/teams/${team?.id ?? ''}/members`, { members: [carl] });
  await gamma.send('PATCH', `${gamma.at}/people/${carl}`, { role: 'coordinator' });
  const tasks = [];
  for (const name of ['Bring the name tags', 'Run the sign-up desk', 'Count the chairs'])
    tasks.push(await handedIn(gamma, 'carl', name));
  return { gamma, owner, tasks };
}

/** Carl, with somebody of his own: Nora, with a total under nought and then at the top. */
async function twoMembers(page: Page) {
  const gamma = await gammaWith(page, { carl: 'member', nora: 'member' });
  await gamma.signInAs('nora');
  const nora = await idOf(gamma);
  return { gamma, nora };
}

const test = base.extend<{
  start: Awaited<ReturnType<typeof carlsStart>>;
  weekly: Awaited<ReturnType<typeof carlsGamma>>;
  two: Awaited<ReturnType<typeof twoMembers>>;
}>({
  start: [async ({ page }, use) => use(await carlsStart(page)), { timeout: 90_000 }],
  weekly: [async ({ page }, use) => use(await carlsGamma(page)), { timeout: 60_000 }],
  two: [async ({ page }, use) => use(await twoMembers(page)), { timeout: 60_000 }],
});

test('AC1: my profile shows my level from all the XP I have earned, and how far it is to the next @phone', async ({
  page,
  weekly: { gamma, carl },
}) => {
  await test.step('Carl opens his profile: with no XP he is on level 1, 50 XP from level 2', async () => {
    await openProgress(page, gamma);
    await reads(closeUp(level(page)), '1 Level 50 XP to level 2.');
    await expect(page.getByRole('progressbar', { name: 'Towards level 2' })).toHaveAttribute(
      'aria-valuenow',
      '0',
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('He works an hour of focus time, 6 XP: 44 XP to go', async () => {
    await recorded(page, gamma, { on: 'Write the post', minutes: 60, done: 'Wrote it' });
    await openProgress(page, gamma);
    await reads(closeUp(level(page)), '1 Level 44 XP to level 2.');
  });
  await test.step('Greta adds 144 XP: 150 in all is level 3, and 150 XP to level 4', async () => {
    await corrected(gamma, carl, 144);
    await gamma.signInAs('carl');
    await openProgress(page, gamma);
    await reads(closeUp(level(page)), '3 Level 150 XP to level 4.');
    await expect(page.getByRole('progressbar', { name: 'Towards level 4' })).toHaveAttribute(
      'aria-valuenow',
      '150',
    );
  });
  await test.step('Three weeks pass with nothing new: he keeps all of it, still level 3', async () => {
    await daysPass(page, gamma, 21);
    await openProgress(page, gamma);
    await reads(closeUp(level(page)), '3 Level 150 XP to level 4.');
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: I keep a streak for every week with at least one approved task or one session; a missed week resets it quietly @phone', async ({
  page,
  weekly: { gamma },
}) => {
  await weeksFarFromNow(gamma);
  const approve = await handedIn(gamma, 'carl', 'Bring the name tags');
  await test.step('Two weeks ago Greta approved his task, and last week he worked 25 minutes', async () => {
    await approve();
    await daysPass(page, gamma, 7);
    await recorded(page, gamma, { on: 'Write the post', minutes: 25, done: 'Wrote it' });
    await daysPass(page, gamma, 7);
    await openProgress(page, gamma);
    await streak(page).scrollIntoViewIfNeeded();
    await reads(
      closeUp(streak(page)),
      '2 Weeks in a row A task or a 25-minute session this week keeps it going.',
    );
    await expectNoAccessibilityViolations(page);
  });
  await test.step('He works a 25-minute session this week: three weeks in a row', async () => {
    await recorded(page, gamma, { on: 'Plan the meetup', minutes: 25, done: 'Planned it' });
    await openProgress(page, gamma);
    await streak(page).scrollIntoViewIfNeeded();
    await reads(closeUp(streak(page)), '3 Weeks in a row This week counts.');
  });
  await test.step('Two weeks pass with nothing: his streak is back at nought, and nothing more is said', async () => {
    await daysPass(page, gamma, 14);
    await openProgress(page, gamma);
    await streak(page).scrollIntoViewIfNeeded();
    await reads(
      closeUp(streak(page)),
      '0 Weeks in a row A task or a 25-minute session this week starts one.',
    );
    await expect(progressCard(page)).not.toContainText(/lost|missed|broke|reset/i);
    await expectNoAccessibilityViolations(page);
  });
});

test('AC3: I earn milestones for a first task, a first event crewed, finishing onboarding, ten tasks and a first playbook @phone', async ({
  page,
  start: { gamma, owner, tasks },
}) => {
  // The tenth milestone takes ten approved tasks, and a member holds three at a time: the last
  // step has seven more done and approved, some thirty requests, inside the criterion it proves.
  test.setTimeout(90_000);
  const [first, ...handed] = tasks;
  const milestone = (name: string) => milestones(page).filter({ hasText: name });
  const reached = async (name: string, state: string) => {
    await openProgress(page, gamma);
    await milestone(name).scrollIntoViewIfNeeded();
    await reads(closeUp(milestone(name)), `${name} ${state}`);
  };
  await test.step('Carl opens his profile: no milestone yet', async () => {
    await openProgress(page, gamma);
    await milestones(page).first().scrollIntoViewIfNeeded();
    await reads(milestones(page), [
      'First task finished Not yet',
      'First event crewed Not yet',
      'Onboarding finished Not yet',
      'Ten tasks finished 0 of 10',
      'First playbook written Not yet',
    ]);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Greta approves his first task: First task finished', async () => {
    await first?.();
    await reached('First task finished', 'Earned');
    await reads(milestone('Ten tasks finished'), 'Ten tasks finished 1 of 10');
  });
  await test.step('He reads the welcome playbook, his last first step: Onboarding finished', async () => {
    await page.goto(`/${gamma.slug}/playbooks`);
    await page.getByRole('link', { name: welcomePlaybook }).click();
    await expect(page.getByRole('heading', { name: welcomePlaybook })).toBeVisible();
    await reached('Onboarding finished', 'Earned');
  });
  await test.step('Nora wraps up the workshop he crewed: First event crewed', async () => {
    await gamma.signInAs('nora');
    await gamma.send('PUT', gamma.url, {
      ...{ kind: 'wrap', expectedMember: owner, attended: 8 },
      ...{ worked: 'The room was ready.', change: 'Allow more time.' },
    });
    await gamma.signInAs('carl');
    await reached('First event crewed', 'Earned');
  });
  await test.step('He publishes his first playbook: First playbook written', async () => {
    await gamma.send('POST', `${gamma.at}/playbooks`, {
      id: randomUUID(),
      content: {
        title: 'Run the sign-up desk',
        category: 'Events',
        purpose: 'Welcome guests as they arrive.',
        body: '## Before the doors open\nPrint the list of guests.',
      },
    });
    await reached('First playbook written', 'Earned');
  });
  await test.step('Nine more of his tasks are approved: Ten tasks finished', async () => {
    for (const approve of handed) await approve();
    for (let more = 4; more <= 10; more += 1)
      await (
        await handedIn(gamma, 'carl', `Task ${more}`)
      )();
    await reached('Ten tasks finished', 'Earned');
    await reads(milestones(page), [
      'First task finished Earned',
      'First event crewed Earned',
      'Onboarding finished Earned',
      'Ten tasks finished Earned',
      'First playbook written Earned',
    ]);
    await expectNoAccessibilityViolations(page);
  });
});

test('A total a lead took under nought is level 1, with the whole way to level 2 said; the top level has no next @phone', async ({
  page,
  two: { gamma, nora },
}) => {
  await corrected(gamma, nora, -10);
  await gamma.signInAs('nora');
  await openProgress(page, gamma);
  await reads(level(page), '1 Level 60 XP to level 2.');
  await expect(page.getByRole('progressbar', { name: 'Towards level 2' })).toHaveAttribute(
    'aria-valuenow',
    '0',
  );
  for (let given = 0; given < 6; given += 1) await corrected(gamma, nora, 500);
  await corrected(gamma, nora, 10);
  await gamma.signInAs('nora');
  await openProgress(page, gamma);
  await reads(level(page), '10 Level You reached the top level.');
  await expect(page.getByRole('progressbar')).toHaveCount(0);
});

/**
 * Opens the profile with the progress held, and measures that nothing moves when it comes: the
 * card that waits is as tall as the card that is drawn, and nothing sticks out of the window.
 */
async function opensInItsRoom(page: Page, gamma: Gamma, state: string) {
  for (const size of [narrowest, desktop]) {
    await page.setViewportSize(size);
    const held = await holdAnswers(page, `**/api/c/${gamma.slug}/progress`);
    await page.goto(`/${gamma.slug}/profile`);
    await held.requested;
    const card = progressCard(page);
    await expect(card).toHaveAttribute('aria-busy', 'true');
    const waited = await card.evaluate((one) => one.getBoundingClientRect().height);
    held.answer(true);
    await expect(card).not.toHaveAttribute('aria-busy', 'true');
    await expect(level(page)).toBeVisible();
    const drawn = await card.evaluate((one) => one.getBoundingClientRect().height);
    const at = `${size.width}, ${state}`;
    expect(Math.abs(waited - drawn), `${at}: ${waited} then ${drawn}`).toBeLessThanOrEqual(1);
    expect(await misfits(page), at).toEqual([]);
    await page.unroute(`**/api/c/${gamma.slug}/progress`);
  }
}

test('Nothing on the progress card moves as it loads, at 320 and 1440, in each of its states @phone', async ({
  page,
  two: { gamma, nora },
}) => {
  await weeksFarFromNow(gamma);
  await gamma.signInAs('carl');
  await opensInItsRoom(page, gamma, 'nothing yet');
  await recorded(page, gamma, { on: 'Write the post', minutes: 25, done: 'Wrote it' });
  await opensInItsRoom(page, gamma, 'this week counts');
  // A week later, the longest sentence: the streak runs to last week, and this week keeps it going.
  await daysPass(page, gamma, 7);
  await gamma.signInAs('carl');
  await opensInItsRoom(page, gamma, 'last week counts');
  await reads(
    streak(page),
    '1 Week in a row A task or a 25-minute session this week keeps it going.',
  );
  await corrected(gamma, nora, -10);
  await gamma.signInAs('nora');
  await opensInItsRoom(page, gamma, 'under nought');
  for (let given = 0; given < 7; given += 1) await corrected(gamma, nora, 500);
  await gamma.signInAs('nora');
  await opensInItsRoom(page, gamma, 'the top level');
});

test('Progress that cannot be loaded says so in its card, and Try again brings it', async ({
  page,
  two: { gamma },
}) => {
  await gamma.signInAs('carl');
  const held = await holdAnswers(page, `**/api/c/${gamma.slug}/progress`);
  await page.goto(`/${gamma.slug}/profile`);
  await held.requested;
  held.answer(false);
  await expect(page.getByText('Your progress could not be loaded.')).toBeVisible();
  await page.unroute(`**/api/c/${gamma.slug}/progress`);
  await page.getByRole('button', { name: 'Try again' }).click();
  await reads(level(page), '1 Level 50 XP to level 2.');
  await expect(page.getByRole('heading', { name: 'Your progress' })).toBeFocused();
});
