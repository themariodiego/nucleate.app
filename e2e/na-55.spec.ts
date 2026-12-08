import { randomUUID } from 'node:crypto';
import { dateIn, meSchema, taskSchema, teamsSchema } from '@nucleate/shared';
import { expect, type Page } from '@playwright/test';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, caption, closeUp } from './support/evidence';
import { button, end, minutesPass, recorded, start, stopClock, title } from './support/focus';
import { copenhagen, gammaWith, welcomePlaybook, type Who } from './support/gamma';
import { holdAnswers } from './support/keyboard';
import { misfits } from './support/measure';
import { wrapWorkshop } from './support/wrap-workshop';

// Story 8.1, "Earn XP for reviewed work": what earns XP, focus time's little with its daily cap,
// a member's own XP history, and a lead's correction. Gamma is on Copenhagen's clock. A browser
// test never moves the server's clock, and these run at any minute of any day: no entry is looked
// for by today's date, and what depends on sessions ending on one day (the cap) is done within
// one day of Gamma's calendar, or done again in a new chapter (`withinOneDay`). The exact edges
// of a day are a Worker test's, with the clock in hand (`apps/worker/src/api/xp.test.ts`).

const narrowest = { width: 320, height: 568 };
const sizes = [{ width: phone.viewport.width, height: phone.viewport.height }, narrowest];
type Gamma = Awaited<ReturnType<typeof gammaWith>>;

/** A member's own XP history: every entry of their ledger, newest first. */
const history = (page: Page) => page.getByRole('list', { name: 'Your XP, newest first' });
const entries = (page: Page) => history(page).getByRole('listitem');
/** The sentence of one entry, newest first, without its time: what a close-up moves in on. */
const sentence = (page: Page, nth: number) => entries(page).nth(nth).locator('p').first();
/** The member's XP, as the page says it over the entries. */
const total = (page: Page, xp: number) => page.getByText(`You have ${xp} XP.`, { exact: true });

async function openHistory(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/xp`);
  await expect(title(page, 'XP history')).toBeVisible();
}

/** Who is signed in, by their id in Gamma. */
const idOf = async (gamma: Gamma) =>
  meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member.id;

/**
 * A task Greta publishes, somebody does and hands in, without the page. `approve` is Greta's
 * approval, which credits its size's XP to whoever did it. The page is left as the member.
 */
async function handedIn(gamma: Gamma, who: Who, name: string, size: 'small' | 'medium' | 'large') {
  await gamma.signInAs('greta');
  const clear = { why: 'It matters.', done: 'It is done.' };
  const { id } = await gamma.task({ title: name, ...clear, state: 'open', size });
  await gamma.signInAs(who);
  await gamma.send('POST', `${gamma.at}/tasks/${id}/claim`);
  const work = { note: 'Done, as asked.', links: ['https://example.com/proof'] };
  await gamma.send('POST', `${gamma.at}/tasks/${id}/submit`, work);
  return {
    id,
    approve: async () => {
      await gamma.signInAs('greta');
      const approved = await gamma.send('POST', `${gamma.at}/tasks/${id}/approve`, {});
      await gamma.signInAs(who);
      return taskSchema.parse(await approved.json());
    },
  };
}

/** A correction Greta makes without the page, as her page would: under an id of its own. */
async function corrected(gamma: Gamma, member: string, xp: number, reason: string) {
  await gamma.signInAs('greta');
  const at = `${gamma.at}/people/${member}/xp-corrections/${randomUUID()}`;
  await gamma.send('PUT', at, { xp, reason });
}

class Midnight extends Error {}
/**
 * Runs what must happen within one day of Gamma's calendar, as a day's cap must: `sameDay` is
 * asked after each thing that ended a session and before anything is expected of it. When
 * midnight has struck since the start, all of it is done again in a chapter of its own, where the
 * whole of it fits in the new day.
 */
async function withinOneDay(
  page: Page,
  scenario: (gamma: Gamma, sameDay: () => void) => Promise<void>,
): Promise<void> {
  const gamma = await gammaWith(page, { nora: 'member' });
  const day = dateIn(new Date(), copenhagen);
  const sameDay = () => {
    if (dateIn(new Date(), copenhagen) !== day) throw new Midnight();
  };
  try {
    await scenario(gamma, sameDay);
  } catch (error) {
    if (!(error instanceof Midnight)) throw error;
    await withinOneDay(page, scenario);
  }
}

/**
 * What AC1 starts from, made without the page: Gamma with a workshop that has ended, which Nora
 * owns and in which Carl held two crew roles; Carl in a team; and two tasks he has handed in, a
 * small one and a large one, that nobody has approved yet. Connecting Claude takes Claude, so
 * Gamma's lead leaves that step out of its first steps: all that is left of Carl's is the welcome
 * playbook. The page is left as Carl.
 *
 * It is some forty requests, and none of them is the criterion. On a quiet machine they take 3
 * seconds; in NA-55's first QA recording the local Worker answered each in a third of a second,
 * and they took 15 of the test's 30, so that it ran out of time before its last three steps. So
 * they are a fixture with a minute of its own, as Playwright gives a slow fixture, and the test's
 * own time is for its steps, filmed or not.
 */
async function carlsWork(page: Page) {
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
  const small = await handedIn(gamma, 'carl', 'Bring the name tags', 'small');
  const large = await handedIn(gamma, 'carl', 'Run the sign-up desk', 'large');
  return { gamma, owner, small, large };
}

const test = base.extend<{ carl: Awaited<ReturnType<typeof carlsWork>> }>({
  carl: [async ({ page }, use) => use(await carlsWork(page)), { timeout: 60_000 }],
});

test('AC1: I receive XP when my task is approved, by its size, when I finish onboarding, and when an event I crewed is wrapped up @phone', async ({
  page,
  carl: { gamma, owner, small, large },
}) => {
  await test.step('Carl opens his XP history: nothing is approved yet, and he has no XP', async () => {
    await openHistory(page, gamma);
    await expect(closeUp(total(page, 0))).toBeVisible();
    await expect(
      page.getByText('XP you earn will appear here, each with what earned it.'),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Greta approves his small task: 10 XP, by its size', async () => {
    await small.approve();
    await page.reload();
    await expect(closeUp(sentence(page, 0))).toHaveText(
      /^10 XP for finishing “Bring the name tags”\./,
    );
    await expect(total(page, 10)).toBeVisible();
  });
  await test.step('She approves his large task: 50 XP', async () => {
    await large.approve();
    await page.reload();
    await expect(closeUp(sentence(page, 0))).toHaveText(
      /^50 XP for finishing “Run the sign-up desk”\./,
    );
    await expect(total(page, 60)).toBeVisible();
  });
  await test.step('Carl reads the welcome playbook, the last of his first steps', async () => {
    await page.goto(`/${gamma.slug}/playbooks`);
    await page.getByRole('link', { name: welcomePlaybook }).click();
    await expect(page.getByRole('heading', { name: welcomePlaybook })).toBeVisible();
  });
  await test.step('He has finished onboarding: 30 XP', async () => {
    await openHistory(page, gamma);
    await expect(closeUp(sentence(page, 0))).toHaveText(/^30 XP for finishing onboarding\./);
    await expect(total(page, 90)).toBeVisible();
  });
  await test.step('Nora publishes the wrap-up of the workshop he crewed: 15 XP', async () => {
    await gamma.signInAs('nora');
    await gamma.send('PUT', gamma.url, {
      ...{ kind: 'wrap', expectedMember: owner, attended: 8 },
      ...{ worked: 'The room was ready.', change: 'Allow more time.' },
    });
    await gamma.signInAs('carl');
    await page.reload();
    await expect(closeUp(sentence(page, 0))).toHaveText(/^15 XP for crewing “Chapter workshop”\./);
  });
  await test.step('His XP is what his entries add up to: 105', async () => {
    await expect(closeUp(total(page, 105))).toBeVisible();
    await expect(entries(page)).toHaveText([/^15 XP/, /^30 XP/, /^50 XP/, /^10 XP/]);
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: focus time earns a little XP with a daily cap, so that finished work always counts for more @phone', async ({
  page,
}) => {
  await withinOneDay(page, async (gamma, sameDay) => {
    const session = (minutes: number, done: string) =>
      recorded(page, gamma, { on: 'Write the post', minutes, done });
    const work = await handedIn(gamma, 'nora', 'Book a room', 'medium');

    await test.step('Nora starts a session and works 25 minutes', async () => {
      await page.goto(`/${gamma.slug}/focus`);
      await page.getByLabel('What are you working on?').fill('Write the post');
      await start(page).click();
      await expect(title(page, 'Write the post')).toBeVisible();
      await minutesPass(page, gamma, 25);
      await page.reload();
      await expect(closeUp(page.getByRole('timer'))).toBeVisible();
    });
    await test.step('She ends it with what she got done', async () => {
      await end(page, 'Outlined the post');
      sameDay();
      await expect(closeUp(start(page))).toBeVisible();
    });
    await test.step('Her XP history: 2 XP for focus time, one for every ten minutes', async () => {
      await openHistory(page, gamma);
      await expect(closeUp(sentence(page, 0))).toHaveText(/^2 XP for focus time\./);
      await expect(total(page, 2)).toBeVisible();
      await expect(
        page.getByText('Focus time earns 1 XP for every 10 minutes, up to 6 XP a day.', {
          exact: false,
        }),
      ).toBeVisible();
    });
    await test.step('25 minutes more the same day: 50 minutes are 5 XP, so 3 more', async () => {
      await session(25, 'Drafted it');
      sameDay();
      await page.reload();
      await expect(closeUp(sentence(page, 0))).toHaveText(/^3 XP for focus time\./);
      await expect(total(page, 5)).toBeVisible();
    });
    await test.step('90 minutes more: a day’s focus time earns 6 XP at most, so 1 more', async () => {
      await session(90, 'Edited it');
      sameDay();
      await page.reload();
      await expect(closeUp(sentence(page, 0))).toHaveText(/^1 XP for focus time\./);
      await expect(total(page, 6)).toBeVisible();
    });
    await test.step('And 50 minutes more add nothing: she stays at 6 XP for the day', async () => {
      await session(50, 'Posted it');
      sameDay();
      await page.reload();
      await expect(closeUp(total(page, 6))).toBeVisible();
      await expect(entries(page)).toHaveText([/^1 XP/, /^3 XP/, /^2 XP/]);
    });
    await test.step('One medium task approved is 25 XP: more than four full days of focus', async () => {
      await work.approve();
      await page.reload();
      await expect(closeUp(sentence(page, 0))).toHaveText(/^25 XP for finishing “Book a room”\./);
      await expect(total(page, 31)).toBeVisible();
    });
  });
});

test('AC3: I can open my XP history and see every entry with its reason @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const began = Date.now();
  const work = await handedIn(gamma, 'nora', 'Book a room', 'medium');
  const nora = await idOf(gamma);
  await work.approve();
  await recorded(page, gamma, { on: 'Plan the meetup', minutes: 30, done: 'Planned it' });
  await corrected(gamma, nora, 5, 'Helped at the stand');
  await gamma.signInAs('nora');

  await test.step('Nora opens Home: her XP, and beside it the way to her XP history', async () => {
    await page.goto(`/${gamma.slug}/home`);
    const link = page.getByRole('link', { name: 'XP history' });
    await link.scrollIntoViewIfNeeded();
    await expect(closeUp(link)).toBeVisible();
    await expect(total(page, 33)).toBeVisible();
  });
  await test.step('She opens it: her XP history, with her 33 XP', async () => {
    await page.getByRole('link', { name: 'XP history' }).click();
    await expect(title(page, 'XP history')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/xp$`));
    await expect(closeUp(total(page, 33))).toBeVisible();
  });
  await test.step('Every entry is there, newest first. A lead’s correction, with who made it and why', async () => {
    await expect(entries(page)).toHaveText([
      /^Greta Example added 5 XP: “Helped at the stand”\./,
      /^3 XP for focus time\./,
      /^25 XP for finishing “Book a room”\./,
    ]);
    await expect(closeUp(sentence(page, 0))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Her 30 minutes of focus time: 3 XP', async () => {
    await expect(closeUp(sentence(page, 1))).toHaveText(/^3 XP for focus time\./);
  });
  await test.step('And the task that was approved, by its name: 25 XP', async () => {
    await expect(closeUp(sentence(page, 2))).toHaveText(/^25 XP for finishing “Book a room”\./);
  });
  await test.step('Each entry says when it was earned', async () => {
    const times = entries(page).locator('time');
    await expect(times).toHaveCount(3);
    for (const said of await times.all()) {
      const at = Date.parse((await said.getAttribute('datetime')) ?? '');
      expect(at).toBeGreaterThanOrEqual(began - 1000);
      expect(at).toBeLessThanOrEqual(Date.now() + 1000);
      await expect(said).toHaveText(/\d{1,2} \w{3}.*, \d{2}:\d{2}$/);
    }
    await expect(closeUp(times.first())).toBeVisible();
  });
  await test.step('On a phone the history fits, and nothing sticks out', async () => {
    const window = page.viewportSize();
    for (const size of sizes) {
      await page.setViewportSize(size);
      await expect(entries(page)).toHaveCount(3);
      expect(await misfits(page), `${size.width} wide`).toEqual([]);
      await expectNoAccessibilityViolations(page);
    }
    await caption(page, 'At 390 and 320 wide her history reads the same', 'bottom');
    if (window) await page.setViewportSize(window);
  });
  await test.step('The entry of a task leads to the task', async () => {
    await history(page).getByRole('link', { name: 'Book a room' }).click();
    await expect(title(page, 'Book a room')).toBeVisible();
  });
  await test.step('Greta opens her own history: it is hers, the fast review, and nothing of Nora’s', async () => {
    await gamma.signInAs('greta');
    await openHistory(page, gamma);
    await expect(closeUp(sentence(page, 0))).toBeVisible();
    await expect(entries(page)).toHaveText([/^5 XP for a fast review of “Book a room”\./]);
    await expect(total(page, 5)).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(/focus time\.|Helped at the stand/);
  });
});

test('AC4: a lead can correct XP with a reason, and I can see the correction @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const work = await handedIn(gamma, 'nora', 'Book a room', 'medium');
  const nora = await idOf(gamma);
  await work.approve();
  await gamma.signInAs('greta');
  // Short, so that the sentence it ends fits a close-up of the film.
  const reason = 'Approved twice';

  await test.step('Greta, a lead, chooses Change for Nora among the people: Correct XP is there', async () => {
    await page.goto(`/${gamma.slug}/people`);
    await page.getByRole('button', { name: 'Change Nora Example' }).click();
    const correct = page.getByRole('dialog').getByRole('button', { name: 'Correct XP' });
    await expect(closeUp(correct)).toBeVisible();
  });
  await test.step('It leads to a page for Nora, which says what she will see', async () => {
    await page.getByRole('dialog').getByRole('button', { name: 'Correct XP' }).click();
    await expect(title(page, 'Correct XP')).toBeVisible();
    await expect(closeUp(page.getByText('For Nora Example.', { exact: false }))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She takes away 10 XP. Without a reason it is not saved', async () => {
    await page.getByRole('radio', { name: 'Take away XP' }).check();
    await page.getByLabel('How much XP').fill('10');
    await button(page, 'Save correction').click();
    await expect(closeUp(page.getByText('Say why, in one line.'))).toBeVisible();
    await expect(page.getByLabel('Reason')).toBeFocused();
  });
  await test.step('She says why, and saves: she is told what was done', async () => {
    await page.getByLabel('Reason').fill(reason);
    await stopClock(page);
    await button(page, 'Save correction').click();
    await expect(closeUp(page.getByText('10 XP taken away.'))).toBeVisible();
    await expect(title(page, 'People')).toBeVisible();
  });
  await page.clock.resume();
  await test.step('The chapter’s history lists it for its leads: who, whose XP, how much and why', async () => {
    await page.goto(`/${gamma.slug}/settings`);
    const listed = page
      .getByRole('list', { name: 'History' })
      .getByText(`Greta Example took away 10 XP from Nora Example: “${reason}”.`);
    await listed.scrollIntoViewIfNeeded();
    await expect(closeUp(listed)).toBeVisible();
  });
  await test.step('Nora opens her XP history: the correction, who made it and why', async () => {
    await gamma.signInAs('nora');
    await openHistory(page, gamma);
    await expect(closeUp(sentence(page, 0))).toHaveText(
      new RegExp(`^Greta Example took away 10 XP: “${reason}”\\.`),
    );
    await expect(entries(page)).toHaveCount(2);
  });
  await test.step('Her XP is 15: the 25 of her task less the 10', async () => {
    await expect(closeUp(total(page, 15))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Carl, a coordinator, opens the same address: correcting XP is for leads', async () => {
    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/people/${nora}/xp`);
    await expect(closeUp(title(page, 'This page is for leads'))).toBeVisible();
    const at = `${gamma.at}/people/${nora}/xp-corrections/${randomUUID()}`;
    await gamma.send('PUT', at, { xp: 50, reason: 'For me' }, 403);
  });
});

test('One press makes one correction, what was typed survives a reload, and more than a member has is taken away all the same @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  const work = await handedIn(gamma, 'nora', 'Book a room', 'small');
  const nora = await idOf(gamma);
  await work.approve();
  await gamma.signInAs('greta');
  await page.goto(`/${gamma.slug}/people/${nora}/xp`);
  await expect(title(page, 'Correct XP')).toBeVisible();
  const amount = page.getByLabel('How much XP');
  const why = page.getByLabel('Reason');
  const save = button(page, 'Save correction');

  // Nothing typed or chosen is lost on a reload.
  await page.getByRole('radio', { name: 'Take away XP' }).check();
  await amount.fill('40');
  await why.fill('Counted twice');
  await page.reload();
  await expect(page.getByRole('radio', { name: 'Take away XP' })).toBeChecked();
  await expect(amount).toHaveValue('40');
  await expect(why).toHaveValue('Counted twice');

  // Nothing is saved that is no whole number from 1 to 500.
  for (const wrong of ['0', '501', '2.5', '-3', 'ten']) {
    await amount.fill(wrong);
    await save.click();
    await expect(page.getByText('Enter a whole number from 1 to 500.')).toBeVisible();
  }
  await expectNoAccessibilityViolations(page);

  // A double click and a held Enter save one correction.
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('/xp-corrections/'))
      sent.push(request.url());
  });
  await amount.fill('4');
  await save.dblclick();
  await expect(title(page, 'People')).toBeVisible();
  await page.goto(`/${gamma.slug}/people/${nora}/xp`);
  await expect(amount).toHaveValue('');
  await page.getByRole('radio', { name: 'Take away XP' }).check();
  await amount.fill('3');
  await why.fill('Counted twice again');
  await why.focus();
  await page.keyboard.down('Enter');
  for (let repeat = 0; repeat < 5; repeat += 1) await page.keyboard.down('Enter');
  await page.keyboard.up('Enter');
  await expect(title(page, 'People')).toBeVisible();
  expect(sent).toHaveLength(2);

  // A correction that got no answer is kept, and saved once when it is sent again. With no answer
  // the server may have saved it, so the page does not say it was not (review 2).
  await page.goto(`/${gamma.slug}/people/${nora}/xp`);
  await amount.fill('2');
  await why.fill('Helped to clear up');
  await page.route('**/xp-corrections/*', (route) => route.abort());
  await save.click();
  await expect(page.getByText('No answer. Save again.')).toBeVisible();
  await expect(why).toHaveValue('Helped to clear up');
  await page.unroute('**/xp-corrections/*');
  await save.click();
  await expect(title(page, 'People')).toBeVisible();
  expect(new Set(sent).size).toBe(3);

  // Nora's ledger has each once: 10 − 4 − 3 + 2.
  await gamma.signInAs('nora');
  await openHistory(page, gamma);
  await expect(entries(page)).toHaveText([
    /^Greta Example added 2 XP: “Helped to clear up”\./,
    /^Greta Example took away 3 XP: “Counted twice again”\./,
    /^Greta Example took away 4 XP: “Counted twice”\./,
    /^10 XP for finishing “Book a room”\./,
  ]);
  await expect(total(page, 5)).toBeVisible();

  // Nora has 5 XP, and 40 are taken away all the same: nothing a lead is told depends on what a
  // member holds (review 1). Her XP is under nought, said with a minus sign and in no red.
  await gamma.signInAs('greta');
  await page.goto(`/${gamma.slug}/people/${nora}/xp`);
  await page.getByRole('radio', { name: 'Take away XP' }).check();
  await amount.fill('40');
  await why.fill('Counted a whole event twice');
  await save.click();
  await expect(title(page, 'People')).toBeVisible();
  await gamma.signInAs('nora');
  await openHistory(page, gamma);
  await expect(entries(page).first()).toHaveText(
    /^Greta Example took away 40 XP: “Counted a whole event twice”\./,
  );
  await expect(page.getByText('You have \u221235 XP.', { exact: true })).toBeVisible();

  // A lead does not correct their own XP, and nobody that of somebody who is not here.
  await gamma.signInAs('greta');
  await page.goto(`/${gamma.slug}/people/${await idOf(gamma)}/xp`);
  await expect(title(page, 'You cannot correct your own XP')).toBeVisible();
  const own = `${gamma.at}/people/${await idOf(gamma)}/xp-corrections/${randomUUID()}`;
  await gamma.send('PUT', own, { xp: 5, reason: 'For me' }, 403);
  await page.goto(`/${gamma.slug}/people/nobody/xp`);
  await expect(title(page, 'There is nobody here')).toBeVisible();
});

test('A long history comes a page at a time, and one that could not be loaded is asked for again @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  const nora = await idOf(gamma);
  for (let made = 1; made <= 53; made += 1) await corrected(gamma, nora, 1, `Shift ${made}`);
  await gamma.signInAs('nora');

  // A history that cannot be loaded says so under the page's title, and Try again brings it.
  await page.route('**/api/c/*/xp', (route) => route.abort());
  await page.goto(`/${gamma.slug}/xp`);
  await expect(page.getByText('Your XP history could not be loaded.')).toBeVisible();
  await expect(title(page, 'XP history')).toBeVisible();
  await expectNoAccessibilityViolations(page);
  await page.unroute('**/api/c/*/xp');
  await page.getByRole('button', { name: 'Try again' }).click();

  // The newest fifty, and the total of all of them.
  await expect(total(page, 53)).toBeVisible();
  await expect(entries(page)).toHaveCount(50);
  await expect(entries(page).first()).toContainText('“Shift 53”');
  const older = page.getByRole('button', { name: 'Older entries' });
  // Older entries that cannot be loaded leave the page as it is, and can be asked for again. One
  // press asks once, also as a double click.
  let asked = 0;
  await page.route('**/api/c/*/xp?before=*', (route) => {
    asked += 1;
    return route.abort();
  });
  await older.dblclick();
  await expect(page.getByText('Older entries could not be loaded.')).toBeVisible();
  await expect(entries(page)).toHaveCount(50);
  expect(asked).toBe(1);
  await page.unroute('**/api/c/*/xp?before=*');
  // From the keyboard, Try again brings the rest: every entry, down to the first. The button
  // leaves with the last page, and the keyboard is on the first entry that came.
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(entries(page)).toHaveCount(53);
  await expect(entries(page).last()).toContainText('“Shift 1”');
  await expect(entries(page).nth(50)).toBeFocused();
  await expect(older).toHaveCount(0);
  expect(await misfits(page)).toEqual([]);
});

// What the first review sent back (docs/reviews/na-55-review.md), each held by a test of its own.

/** Gamma, where Nora has 10 XP for a small task, and Greta, a lead, is signed in. */
async function greta(page: Page) {
  const gamma = await gammaWith(page, { nora: 'member' });
  const work = await handedIn(gamma, 'nora', 'Book a room', 'small');
  const nora = await idOf(gamma);
  await work.approve();
  await gamma.signInAs('greta');
  const change = page.getByRole('button', { name: 'Change Nora Example' });
  return {
    gamma,
    nora,
    change,
    /** From the people, by the keyboard: Nora's Change, then Correct XP in the sheet. */
    byKeyboard: async () => {
      await page.goto(`/${gamma.slug}/people`);
      await change.focus();
      await page.keyboard.press('Enter');
      const correctXp = page.getByRole('dialog').getByRole('button', { name: 'Correct XP' });
      await correctXp.focus();
      await page.keyboard.press('Enter');
      await expect(title(page, 'Correct XP')).toBeVisible();
    },
    takeAway: async (xp: string, reason: string) => {
      await page.getByRole('radio', { name: 'Take away XP' }).check();
      await page.getByLabel('How much XP').fill(xp);
      await page.getByLabel('Reason').fill(reason);
    },
  };
}

/** The toast that says `words`, and that all of them are drawn: none is cut off at its end. */
async function toastSaysWhole(page: Page, words: string) {
  const said = page.getByText(words, { exact: true });
  await expect(said).toBeVisible();
  const { needs, has } = await said.evaluate((element) => ({
    needs: element.scrollWidth,
    has: element.clientWidth,
  }));
  expect(needs, `“${words}” needs ${needs} pixels and has ${has}`).toBeLessThanOrEqual(has);
}

test('Correct XP never leaves the keyboard on nothing: on arrival, after Cancel, after a save and after a refusal @phone', async ({
  page,
}) => {
  const { gamma, nora, change, byKeyboard, takeAway } = await greta(page);

  await test.step('Greta goes from Nora’s Change to Correct XP by the keyboard: the title takes it', async () => {
    await byKeyboard();
    await expect(closeUp(title(page, 'Correct XP'))).toBeFocused();
  });
  await test.step('Cancel leads back to the people, with the keyboard on Nora’s Change', async () => {
    await takeAway('3', 'Typed and let go');
    await button(page, 'Cancel').click();
    await expect(title(page, 'People')).toBeVisible();
    await expect(closeUp(change)).toBeFocused();
  });
  await test.step('What she typed went with Cancel', async () => {
    await page.goto(`/${gamma.slug}/people/${nora}/xp`);
    await expect(closeUp(page.getByLabel('How much XP'))).toHaveValue('');
    await expect(page.getByLabel('Reason')).toHaveValue('');
  });
  await test.step('Saved, she is back among the people with the keyboard on Nora’s Change', async () => {
    await byKeyboard();
    await takeAway('2', 'Counted twice');
    await page.getByLabel('Reason').press('Enter');
    await expect(title(page, 'People')).toBeVisible();
    await expect(closeUp(change)).toBeFocused();
  });
  await test.step('When the server refuses her, the card’s title takes the keyboard', async () => {
    await byKeyboard();
    await takeAway('1', 'Refused');
    await page.route('**/xp-corrections/*', (route) => route.fulfill({ status: 403 }));
    await button(page, 'Save correction').click();
    await expect(closeUp(title(page, 'This page is for leads'))).toBeFocused();
    await page.unroute('**/xp-corrections/*');
  });
});

test('Both new pages mark their place in the navigation, and the history has a way back @phone', async ({
  page,
}) => {
  const { gamma, nora } = await greta(page);

  await test.step('On Correct XP, More is marked: it is a page of the people, behind More', async () => {
    await page.goto(`/${gamma.slug}/people/${nora}/xp`);
    await expect(title(page, 'Correct XP')).toBeVisible();
    const more = page.getByRole('button', { name: 'More', exact: true });
    await expect(closeUp(more)).toHaveAttribute('aria-current', 'true');
  });
  await test.step('On her XP history, Home is marked: Home leads to it', async () => {
    await openHistory(page, gamma);
    const home = page.getByRole('link', { name: 'Home', exact: true });
    await expect(closeUp(home)).toHaveAttribute('aria-current', 'true');
  });
  await test.step('Back to Home leads home', async () => {
    const back = page.getByRole('link', { name: 'Back to Home' });
    await expect(back).toBeVisible();
    expect((await back.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await back.click();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/home$`));
    const link = page.getByRole('link', { name: 'XP history' });
    await link.scrollIntoViewIfNeeded();
    await expect(closeUp(link)).toBeVisible();
  });
  await test.step('Pressed by the keyboard, Back to Home leaves the keyboard on Home’s title', async () => {
    await openHistory(page, gamma);
    await page.getByRole('link', { name: 'Back to Home' }).press('Enter');
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/home$`));
    await expect(closeUp(page.getByRole('heading', { level: 1 }))).toBeFocused();
  });
});

test('Home’s way to the XP history is a target 44 pixels high @phone', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  await page.goto(`/${gamma.slug}/home`);
  const link = page.getByRole('link', { name: 'XP history' });
  await link.scrollIntoViewIfNeeded();
  await expect(closeUp(link)).toBeVisible();
  const box = await link.boundingBox();
  expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  expect(box?.width ?? 0).toBeGreaterThanOrEqual(44);
});

test('The correction’s toasts are said whole on a phone 320 wide @phone', async ({ page }) => {
  const { byKeyboard, takeAway } = await greta(page);
  await page.setViewportSize(narrowest);
  await byKeyboard();
  await takeAway('2', 'Counted twice');

  await test.step('A correction the server did not save says so whole', async () => {
    await page.route('**/xp-corrections/*', (route) => route.fulfill({ status: 500 }));
    await stopClock(page);
    await button(page, 'Save correction').click();
    await toastSaysWhole(page, 'Not saved. Try again.');
    await expect(closeUp(page.getByText('Not saved. Try again.'))).toBeVisible();
    await page.unroute('**/xp-corrections/*');
  });
  await page.clock.resume();
  await test.step('A correction that got no answer says so whole', async () => {
    await page.route('**/xp-corrections/*', (route) => route.abort());
    await stopClock(page);
    await button(page, 'Save correction').click();
    await toastSaysWhole(page, 'No answer. Save again.');
    await expect(closeUp(page.getByText('No answer. Save again.'))).toBeVisible();
    await page.unroute('**/xp-corrections/*');
  });
  await page.clock.resume();
  await test.step('Saved, the toast says what was done whole', async () => {
    await stopClock(page);
    await button(page, 'Save correction').click();
    await toastSaysWhole(page, '2 XP taken away.');
    await expect(closeUp(page.getByText('2 XP taken away.'))).toBeVisible();
    // Back among the people, whose top holds the logotype: the caption goes along the bottom.
    await caption(page, 'Saved, the toast says what was done whole', 'bottom');
  });
  await page.clock.resume();
});

test('While the member is asked for, the correction’s card keeps the form’s own room, at every width @phone', async ({
  page,
}) => {
  const { gamma, nora } = await greta(page);
  for (const size of [narrowest, ...sizes.slice(0, 1), { width: 1440, height: 900 }]) {
    const held = await holdAnswers(page, `**/api/c/*/people/${nora}`);
    await page.setViewportSize(size);
    await page.goto(`/${gamma.slug}/people/${nora}/xp`);
    await held.requested;
    const waiting = page.locator('[aria-busy="true"]');
    await expect(waiting).toBeVisible();
    const before = (await waiting.boundingBox())?.height ?? 0;
    held.answer(true);
    await expect(title(page, 'Correct XP')).toBeVisible();
    const after = (await page.locator('form').locator('xpath=..').boundingBox())?.height ?? 0;
    expect(
      Math.abs(before - after),
      `${size.width} wide: ${before} waiting, ${after} loaded`,
    ).toBeLessThanOrEqual(2);
    await page.unroute(`**/api/c/*/people/${nora}`);
  }
});

test('The XP history stands in the reading column, 720 pixels, as the guide says @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });
  await gamma.signInAs('nora');
  await page.setViewportSize({ width: 1440, height: 900 });
  await openHistory(page, gamma);
  const card = title(page, 'XP history').locator(
    'xpath=ancestor::div[contains(@class, "rounded-card")][1]',
  );
  expect((await card.boundingBox())?.width).toBe(720);
});

// What the second review sent back (docs/reviews/na-55-review.md), each held by a test of its own.

test('A correction whose answer was lost is made once, also when it is changed and saved again @phone', async ({
  page,
}) => {
  const { gamma, byKeyboard, takeAway } = await greta(page);
  await page.setViewportSize(narrowest);
  const sent = new Set<string>();
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('/xp-corrections/'))
      sent.add(request.url());
  });
  await byKeyboard();
  await takeAway('2', 'Counted twice');

  await test.step('Saved, but its answer is lost: the page says no answer came, not that it was not saved', async () => {
    await page.route('**/xp-corrections/*', async (route) => {
      const saved = await route.fetch();
      expect(saved.ok()).toBe(true);
      await route.abort();
    });
    await stopClock(page);
    await button(page, 'Save correction').click();
    await toastSaysWhole(page, 'No answer. Save again.');
    await expect(closeUp(page.getByText('No answer. Save again.'))).toBeVisible();
    await expect(page.getByText('Not saved. Try again.')).toHaveCount(0);
    await page.unroute('**/xp-corrections/*');
  });
  await page.clock.resume();
  await test.step('Changed and saved again, it is not made twice: the page says one was saved', async () => {
    await page.getByLabel('How much XP').fill('3');
    await stopClock(page);
    await button(page, 'Save correction').click();
    await toastSaysWhole(page, 'Already saved, as first sent.');
    await expect(closeUp(page.getByText('Already saved, as first sent.'))).toBeVisible();
    await expect(page.getByText('Not saved. Try again.')).toHaveCount(0);
    await expect(title(page, 'People')).toBeVisible();
    // Back among the people, whose top holds the logotype: the caption goes along the bottom.
    await caption(page, 'Changed and saved again, it is not made twice', 'bottom');
  });
  await page.clock.resume();
  // Both presses asked for one correction, under one id.
  expect(sent.size).toBe(1);
  await test.step('Nora’s history holds the correction once, as it was first sent', async () => {
    await gamma.signInAs('nora');
    await openHistory(page, gamma);
    await expect(entries(page)).toHaveText([
      /^Greta Example took away 2 XP: “Counted twice”\./,
      /^10 XP for finishing “Book a room”\./,
    ]);
    await expect(closeUp(total(page, 8))).toBeVisible();
    // At 320 the caption takes two lines, over the logotype at the top: it goes along the bottom.
    await caption(page, 'Nora’s history holds the correction once, as it was first sent', 'bottom');
  });
});

test('My week writes XP under nought with a minus sign, as Home and the history do @phone', async ({
  page,
}) => {
  const { gamma, nora } = await greta(page);
  await corrected(gamma, nora, -40, 'Counted a whole event twice');
  await gamma.signInAs('nora');
  await page.goto(`/${gamma.slug}/week`);
  await expect(title(page, 'My week')).toBeVisible();
  const thisWeek = page.getByRole('table', { name: 'This week' });
  const xpOfTheWeek = thisWeek
    .getByRole('row', { name: /^Total\b/ })
    .getByRole('cell')
    .last();
  await test.step('Nora’s week has 40 XP taken away: a minus sign, not a hyphen', async () => {
    await xpOfTheWeek.scrollIntoViewIfNeeded();
    // 10 for the task and 40 taken away, or the 40 alone where midnight began a new week between.
    await expect(closeUp(xpOfTheWeek)).toHaveText(/^−(30|40)$/);
    await expect(thisWeek).not.toContainText(/-\d/);
  });
});
