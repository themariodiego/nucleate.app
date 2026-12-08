import { randomUUID } from 'node:crypto';
import { addDays, dateIn, meSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { phone } from '../scripts/lib/screens.mjs';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, caption, closeUp } from './support/evidence';
import { stopClock, title } from './support/focus';
import { gammaWith, type Who } from './support/gamma';
import { holdAnswers } from './support/keyboard';
import { misfits } from './support/measure';

// Story 8.2, "See the weekly leaderboard": Rank, the week's board of a chapter. Each test makes a
// Gamma of its own, whose people earn their XP by a lead's correction, the quickest XP there is
// to give through the API; a correction is XP from finished work as far as Rank is concerned.
// What focus time earns is left out of Rank, which a Worker test proves for every answer another
// member or a lead can read (`apps/worker/src/api/rank.test.ts`). A browser test never moves the
// server's clock: the reset of a week is seen by letting a day pass for the whole chapter, on
// UTC's calendar, where a day is always 24 hours, so that it holds at any hour of any weekday.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const seedToken = { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` };
const narrowest = { width: 320, height: 568 };
const desktop = { width: 1440, height: 900 };
const onPhone = { width: phone.viewport.width, height: phone.viewport.height };

/** The XP Greta gives a member, without the page, as her correction page would. */
async function given(gamma: Gamma, member: string, xp: number) {
  await gamma.signInAs('greta');
  const reason = xp > 0 ? 'Ran the stand at the fair' : 'Counted twice';
  const at = `${gamma.at}/people/${member}/xp-corrections/${randomUUID()}`;
  await gamma.send('PUT', at, { xp, reason });
}

/** Who is signed in, by their id in Gamma. */
const idOf = async (gamma: Gamma, who: string) => {
  await gamma.signInAs(who);
  return meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member.id;
};

/** Gamma with Carl, Nora and whoever else is named, each with their id. The page is Greta's. */
async function gammaOf(page: Page, ...more: string[]) {
  const gamma = await gammaWith(page, { carl: 'member', nora: 'member' });
  const ids: Record<string, string> = await gamma.joined(...more);
  for (const who of ['carl', 'nora'] as Who[]) ids[who] = await idOf(gamma, who);
  await gamma.signInAs('greta');
  // On UTC's calendar, where every day is 24 hours: a day that passes is one date back.
  await gamma.send('PATCH', `${gamma.at}/settings`, { timeZone: 'UTC' });
  return { gamma, ids };
}

/** Lets days pass for the whole of Gamma: every moment it keeps moves back by as much. */
async function daysPass(page: Page, gamma: Gamma, days: number) {
  const sent = await page.request.post(`/api/demo/c/${gamma.slug}/days-pass`, {
    headers: seedToken,
    data: { days },
  });
  expect(sent.status(), `${days} days pass`).toBe(204);
}

async function openRank(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/rank`);
  await expect(title(page, 'Rank')).toBeVisible();
}

/** A list of the board by its name, and its rows as they read. */
const list = (page: Page, name: string) => page.getByRole('list', { name, exact: true });
const rows = (page: Page, name: string) => list(page, name).getByRole('listitem');
/** The member's own figures of the week shown: their XP, and their place where they have one. */
const yours = (page: Page, week: 'this' | 'last') =>
  page.getByRole('group', { name: `You ${week} week` });
const tab = (page: Page, name: 'This week' | 'Last week') => page.getByRole('tab', { name });
const choice = (page: Page, name: 'Show me' | 'Leave me off') =>
  page.getByRole('radio', { name, exact: true });
/**
 * What a row or a group says, as a person reads it: its words one after another, without what is
 * hidden from a screen reader (a photo's letters), each of several things as one line.
 */
async function reads(thing: Locator, words: string | RegExp | string[]) {
  const read = () =>
    thing.evaluateAll((all) =>
      all.map((one) => {
        const parts: string[] = [];
        const walker = document.createTreeWalker(one, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (!node.parentElement?.closest('[aria-hidden="true"]'))
            parts.push(node.textContent ?? '');
        }
        return parts.join(' ').replace(/\s+/g, ' ').trim();
      }),
    );
  const one = async () => (await read()).join(' | ');
  if (Array.isArray(words)) await expect.poll(read).toEqual(words);
  else if (typeof words === 'string') await expect.poll(one).toBe(words);
  else await expect.poll(one).toMatch(words);
}

/**
 * AC1's board: twelve people beside Carl and Nora, each with the XP Greta gives them this week.
 * Nora is thirteenth, with Kai above her and Liv below. Some sixty requests, none of them the
 * criterion: a fixture with time of its own (`docs/TEST_STRATEGY.md`, section 2).
 */
const crowd = {
  'Ada Example': 120,
  'Bo Sample': 110,
  'Cleo Demo': 100,
  'Dag Example': 90,
  'Eli Sample': 80,
  carl: 70,
  'Fia Demo': 60,
  'Gus Example': 50,
  'Hal Sample': 40,
  'Ina Demo': 30,
  'Jon Example': 25,
  'Kai Sample': 20,
  nora: 15,
  'Liv Demo': 10,
};
async function aBusyWeek(page: Page) {
  const people = Object.keys(crowd).filter((name) => name.includes(' '));
  const { gamma, ids } = await gammaOf(page, ...people);
  for (const [who, xp] of Object.entries(crowd)) await given(gamma, ids[who] ?? '', xp);
  await gamma.signInAs('nora');
  return gamma;
}

const test = base.extend<{ busy: Gamma }>({
  busy: [async ({ page }, use) => use(await aBusyWeek(page)), { timeout: 90_000 }],
});

test('AC1: Rank shows this week’s top ten in my chapter by XP, then my own place with the people just above and below me @phone', async ({
  page,
  busy: gamma,
}) => {
  const top = () => rows(page, 'Top ten this week');
  await test.step('Nora opens Rank: she has 15 XP this week, and is 13th', async () => {
    await openRank(page, gamma);
    await reads(closeUp(yours(page, 'this')), '15 XP this week 13th Your place');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('The week’s top ten, by XP: Ada is first, with 120', async () => {
    await expect(top()).toHaveCount(10);
    await reads(closeUp(top().first()), '1st Ada Example 120 XP');
    await reads(top().nth(1), '2nd Bo Sample 110 XP');
    await reads(top().nth(2), '3rd Cleo Demo 100 XP');
  });
  await test.step('Down the list by XP: Carl is sixth with 70', async () => {
    await reads(top(), [
      '1st Ada Example 120 XP',
      '2nd Bo Sample 110 XP',
      '3rd Cleo Demo 100 XP',
      '4th Dag Example 90 XP',
      '5th Eli Sample 80 XP',
      '6th Carl Example 70 XP',
      '7th Fia Demo 60 XP',
      '8th Gus Example 50 XP',
      '9th Hal Sample 40 XP',
      '10th Ina Demo 30 XP',
    ]);
    await top().nth(5).scrollIntoViewIfNeeded();
    await reads(closeUp(top().nth(5)), '6th Carl Example 70 XP');
  });
  await test.step('Tenth is Ina, with 30: the last of the top ten', async () => {
    await top().nth(9).scrollIntoViewIfNeeded();
    await reads(closeUp(top().nth(9)), '10th Ina Demo 30 XP');
  });
  await test.step('Then Nora’s own place, with Kai just above her and Liv just below', async () => {
    const around = list(page, 'Around your place');
    await around.scrollIntoViewIfNeeded();
    await expect(page.getByRole('heading', { name: 'Around your place' })).toBeVisible();
    await reads(closeUp(around.getByRole('listitem')), [
      '12th Kai Sample 20 XP',
      '13th Nora Example You · 15 XP',
      '14th Liv Demo 10 XP',
    ]);
  });
  await test.step('Jon, eleventh, is neither among the ten nor beside her', async () => {
    await expect(page.getByText('Jon Example')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: the board starts again on the chapter’s first day of the week, and last week’s board stays viewable @phone', async ({
  page,
}) => {
  const { gamma, ids } = await gammaOf(page);
  // Today and yesterday by UTC's calendar, which Gamma is on: the days its weeks start on below.
  // Within two minutes of UTC's midnight, the test waits for it to pass, so that the XP given
  // below is given on the day its week starts, and not on the next.
  const toMidnight = 86_400_000 - (Date.now() % 86_400_000);
  if (toMidnight < 120_000) await page.waitForTimeout(toMidnight + 1_000);
  const today = dateIn(new Date(), 'UTC');
  const dayOf = (date: string) =>
    new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' })
      .format(new Date(`${date}T12:00:00Z`))
      .toLowerCase();
  const [todays, yesterdays] = [dayOf(today), dayOf(addDays(today, -1))];
  const named = (day: string) => day.charAt(0).toUpperCase() + day.slice(1);
  const weekFrom = (day: string) => gamma.send('PATCH', `${gamma.at}/settings`, { weekStart: day });
  await weekFrom(todays);
  await given(gamma, ids.carl ?? '', 30);
  await given(gamma, ids.nora ?? '', 20);
  await gamma.signInAs('nora');
  const board = (week: 'this' | 'last') => rows(page, `Top ten ${week} week`);

  await test.step(`Gamma’s weeks start today, a ${named(todays)}: Carl leads with 30, Nora is second`, async () => {
    await openRank(page, gamma);
    await reads(closeUp(board('this')), ['1st Carl Example 30 XP', '2nd Nora Example You · 20 XP']);
  });
  await test.step('A day passes for the chapter: their XP is from the day before its week began', async () => {
    await daysPass(page, gamma, 1);
    await page.reload();
    await expect(title(page, 'Rank')).toBeVisible();
    await reads(closeUp(yours(page, 'this')), /^0 XP this week/);
  });
  await test.step('The board has started again: nobody has a place this week', async () => {
    await expect(closeUp(page.getByText('Nobody has a place this week yet.'))).toBeVisible();
    await expect(page.getByRole('button', { name: 'Find a task' })).toBeVisible();
    await expect(board('this')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Last week’s board is still there: Carl first with 30, Nora second with 20', async () => {
    await tab(page, 'Last week').click();
    await reads(closeUp(board('last')), ['1st Carl Example 30 XP', '2nd Nora Example You · 20 XP']);
    await reads(yours(page, 'last'), '20 XP last week 2nd Your place');
  });
  await test.step(`Greta has the weeks start on ${named(yesterdays)}s: the same XP is this week’s again`, async () => {
    await gamma.signInAs('greta');
    await weekFrom(yesterdays);
    await gamma.signInAs('nora');
    await page.reload();
    await expect(tab(page, 'This week')).toHaveAttribute('aria-selected', 'true');
    await reads(closeUp(board('this')), ['1st Carl Example 30 XP', '2nd Nora Example You · 20 XP']);
    await expectNoAccessibilityViolations(page);
  });
});

test('AC3: the board follows the chapter’s setting; someone who is not taking part is not listed and sees only their own numbers @phone', async ({
  page,
}) => {
  const { gamma, ids } = await gammaOf(page, 'Ada Example');
  await given(gamma, ids.carl ?? '', 30);
  await given(gamma, ids.nora ?? '', 20);
  await given(gamma, ids['Ada Example'] ?? '', 10);
  const board = () => rows(page, 'Top ten this week');
  const setting = async (leaderboard: string) => {
    await gamma.signInAs('greta');
    await gamma.send('PATCH', `${gamma.at}/settings`, { leaderboard });
  };

  await test.step('Everyone is on Rank, with an opt-out, as a chapter starts: Carl sees all three', async () => {
    await gamma.signInAs('carl');
    await openRank(page, gamma);
    await reads(closeUp(board()), [
      '1st Carl Example You · 30 XP',
      '2nd Nora Example 20 XP',
      '3rd Ada Example 10 XP',
    ]);
  });
  await test.step('Nora leaves Rank on her page', async () => {
    await gamma.signInAs('nora');
    await openRank(page, gamma);
    await choice(page, 'Show me').scrollIntoViewIfNeeded();
    await expect(choice(page, 'Show me')).toBeChecked();
    await stopClock(page);
    await choice(page, 'Leave me off').click();
    await expect(closeUp(page.getByText('You left Rank.', { exact: true }))).toBeVisible();
    await expect(choice(page, 'Leave me off')).toBeChecked();
  });
  await page.clock.resume();
  await test.step('She sees only her own numbers: her 20 XP, and no board', async () => {
    await reads(closeUp(yours(page, 'this')), '20 XP this week Only you see your XP here.');
    await expect(board()).toHaveCount(0);
    await expect(list(page, 'Around your place')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Carl’s board no longer lists her: Ada is second now', async () => {
    await gamma.signInAs('carl');
    await page.reload();
    await reads(closeUp(board()), ['1st Carl Example You · 30 XP', '2nd Ada Example 10 XP']);
  });
  await test.step('Greta sets Rank to members who opt in: Carl has not, and sees only his own', async () => {
    await setting('opt-in');
    await gamma.signInAs('carl');
    await page.reload();
    await reads(closeUp(yours(page, 'this')), '30 XP this week Only you see your XP here.');
    await expect(choice(page, 'Leave me off')).toBeChecked();
    await expect(board()).toHaveCount(0);
  });
  await test.step('Carl opts in: he is listed, alone, first', async () => {
    await choice(page, 'Show me').click();
    await reads(closeUp(board()), ['1st Carl Example You · 30 XP']);
    await reads(yours(page, 'this'), '30 XP this week 1st Your place');
  });
  await test.step('Greta turns Rank off: nobody is listed, and Carl sees only his own numbers', async () => {
    await setting('off');
    await gamma.signInAs('carl');
    await page.reload();
    await reads(
      closeUp(yours(page, 'this')),
      '30 XP this week Rank is off in Gamma. Only you see your XP here.',
    );
    await expect(page.getByRole('radiogroup')).toHaveCount(0);
    await expect(board()).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
});

test('AC4: people with the same XP share a place @phone', async ({ page }) => {
  const { gamma, ids } = await gammaOf(page, 'Ada Example');
  await given(gamma, ids.carl ?? '', 30);
  await given(gamma, ids.nora ?? '', 30);
  await given(gamma, ids['Ada Example'] ?? '', 20);
  await gamma.signInAs('nora');

  await test.step('Carl and Nora both have 30 XP: they share first place', async () => {
    await openRank(page, gamma);
    await reads(closeUp(rows(page, 'Top ten this week')), [
      '1st Carl Example 30 XP',
      '1st Nora Example You · 30 XP',
      '3rd Ada Example 20 XP',
    ]);
  });
  await test.step('Nora reads it as hers: first place, shared', async () => {
    await reads(closeUp(yours(page, 'this')), '30 XP this week 1st Your place, shared');
  });
  await test.step('Ada, with less, comes after the two of them: third', async () => {
    const ada = rows(page, 'Top ten this week').nth(2);
    await ada.scrollIntoViewIfNeeded();
    await reads(closeUp(ada), '3rd Ada Example 20 XP');
    await expectNoAccessibilityViolations(page);
  });
});

test('A week a correction took under nought takes no place, and reads with a minus sign @phone', async ({
  page,
}) => {
  const { gamma, ids } = await gammaOf(page);
  await given(gamma, ids.carl ?? '', 30);
  await given(gamma, ids.nora ?? '', -10);
  await gamma.signInAs('nora');
  await openRank(page, gamma);
  await reads(
    closeUp(yours(page, 'this')),
    '−10 XP this week Earn XP from finished work to get a place.',
  );
  await reads(rows(page, 'Top ten this week'), ['1st Carl Example 30 XP']);
  await gamma.signInAs('carl');
  await page.reload();
  await expect(page.getByText('Nora Example')).toHaveCount(0);
});

/**
 * Opens Rank with its answer held, and measures that nothing moves when it comes: the one card
 * that waits stands where Rank's card stands, and reaches down to the foot of the member's own
 * figures. What comes under them, the board, a sentence or her choice, comes at the page's foot.
 */
async function opensInItsRoom(page: Page, gamma: Gamma, size: typeof desktop, state: string) {
  await page.setViewportSize(size);
  const held = await holdAnswers(page, `**/api/c/${gamma.slug}/rank`);
  await page.goto(`/${gamma.slug}/rank`);
  await held.requested;
  const waiting = page.locator('main [aria-busy="true"]');
  await expect(waiting).toHaveCount(1);
  const waited = await waiting.evaluate((card) => {
    const box = card.getBoundingClientRect();
    const end = card.lastElementChild?.getBoundingClientRect().bottom ?? 0;
    return { top: box.top, reach: end - box.top };
  });
  held.answer(true);
  const figures = yours(page, 'this').getByText('XP this week', { exact: true });
  await expect(figures).toBeVisible();
  const card = page.locator('main [class*="rounded-card"]').first();
  const top = await card.evaluate((one) => one.getBoundingClientRect().top);
  const end = await figures.evaluate((one) => one.getBoundingClientRect().bottom);
  const at = `${size.width}, ${state}`;
  expect(Math.abs(waited.top - top), `${at}: Rank’s card`).toBeLessThanOrEqual(1);
  expect(Math.abs(waited.reach - (end - top)), `${at}: down to her figures`).toBeLessThanOrEqual(1);
  await page.unroute(`**/api/c/${gamma.slug}/rank`);
}

test('Rank fits the narrowest phone, cuts a long name on one line, and keeps its room while it loads @phone', async ({
  page,
}) => {
  const long = 'Maximiliana Konstantinopoulou-Example';
  const { gamma, ids } = await gammaOf(page, long);
  await given(gamma, ids[long] ?? '', 40);
  await given(gamma, ids.nora ?? '', 20);
  await gamma.signInAs('nora');
  for (const size of [narrowest, onPhone, desktop]) {
    await opensInItsRoom(page, gamma, size, 'on Rank, second');
    const top = rows(page, 'Top ten this week');
    await expect(top).toHaveCount(2);
    // Each row is one line high, the long name cut inside it.
    const heights = await top.evaluateAll((items) =>
      items.map((item) => item.getBoundingClientRect().height),
    );
    // Each row is the height of its photo and its room, the hairline under all but the last.
    expect(
      Math.max(...heights) - Math.min(...heights),
      `${size.width}: rows of one height, ${heights.join(', ')}`,
    ).toBeLessThanOrEqual(1);
    // Nothing sticks out, and only the long name is cut, on its one line.
    expect(await misfits(page), `${size.width} wide`).toEqual(
      size === desktop ? [] : [`<span> ${long.slice(0, 40)} is cut`],
    );
  }
  await expectNoAccessibilityViolations(page);
  // Rank stands in a form's column, 440 pixels, as every place but Board: its rows are short.
  const column = await title(page, 'Rank')
    .locator('xpath=ancestor::div[contains(@class, "rounded-card")][1]')
    .boundingBox();
  expect(column?.width).toBe(440);
});

test('Nothing on Rank moves as it loads, in every state of the chapter’s setting and her choice @phone', async ({
  page,
}) => {
  const { gamma, ids } = await gammaOf(page);
  await given(gamma, ids.carl ?? '', 30);
  await given(gamma, ids.nora ?? '', 30);
  const setting = async (leaderboard: string) => {
    await gamma.signInAs('greta');
    await gamma.send('PATCH', `${gamma.at}/settings`, { leaderboard });
    await gamma.signInAs('nora');
  };
  const sizes = [narrowest, desktop];
  // Everyone, with an opt-out: Nora is on Rank, and shares first place with Carl.
  await gamma.signInAs('nora');
  for (const size of sizes) await opensInItsRoom(page, gamma, size, 'a shared place');
  await reads(yours(page, 'this'), '30 XP this week 1st Your place, shared');
  // Only members who opt in: Nora has chosen nothing.
  await setting('opt-in');
  for (const size of sizes) await opensInItsRoom(page, gamma, size, 'not opted in');
  await expect(choice(page, 'Leave me off')).toBeChecked();
  // Rank off.
  await setting('off');
  for (const size of sizes) await opensInItsRoom(page, gamma, size, 'Rank off');
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
  // Everyone, with an opt-out, and Nora has left.
  await setting('opt-out');
  await gamma.send('PUT', `${gamma.at}/rank/choice`, { takingPart: false });
  for (const size of sizes) await opensInItsRoom(page, gamma, size, 'left Rank');
  await expect(choice(page, 'Leave me off')).toBeChecked();
});

test('Leaving Rank that is not saved says so whole at 320, and keeps the choice that is kept @phone', async ({
  page,
}) => {
  const { gamma } = await gammaOf(page);
  await gamma.signInAs('nora');
  await page.setViewportSize(narrowest);
  await openRank(page, gamma);
  const toastWhole = async (words: string) => {
    const said = page.getByText(words, { exact: true });
    await expect(closeUp(said)).toBeVisible();
    const { needs, has } = await said.evaluate((one) => ({
      needs: one.scrollWidth,
      has: one.clientWidth,
    }));
    expect(needs, `“${words}”`).toBeLessThanOrEqual(has);
  };
  await test.step('The server refuses: “Not saved. Try again.”, and she is still shown', async () => {
    await page.route('**/rank/choice', (route) => route.fulfill({ status: 500 }));
    await stopClock(page);
    await choice(page, 'Leave me off').click();
    await toastWhole('Not saved. Try again.');
    await expect(choice(page, 'Show me')).toBeChecked();
    await expect(choice(page, 'Show me')).toBeFocused();
    await page.unroute('**/rank/choice');
    // The logotype is at the top of a phone's screen: the caption goes along the bottom.
    await caption(page, 'The server refuses: “Not saved. Try again.”', 'bottom');
  });
  await page.clock.resume();
  await test.step('No answer comes, though the server saved it: Rank is read again, and she is off it', async () => {
    // The choice reaches the server, and its answer is lost on the way back.
    await page.route('**/rank/choice', async (route) => {
      await route.fetch();
      await route.abort();
    });
    await stopClock(page);
    await choice(page, 'Leave me off').click();
    await toastWhole('No answer. Check your choice.');
    await expect(choice(page, 'Leave me off')).toBeChecked();
    await expect(choice(page, 'Leave me off')).toBeFocused();
    await page.unroute('**/rank/choice');
    await caption(page, 'No answer comes: “No answer. Check your choice.”', 'bottom');
  });
  await page.clock.resume();
  await test.step('Saved, the toast is whole too, and the keyboard stays on her choice', async () => {
    await stopClock(page);
    await choice(page, 'Show me').click();
    await toastWhole('You are on Rank.');
    await expect(choice(page, 'Show me')).toBeFocused();
    await caption(page, 'Saved, the toast is whole too', 'bottom');
  });
  await page.clock.resume();
});

/** Where a thing stands in the window. */
const boxOf = (thing: Locator) =>
  thing.evaluate((one) => {
    const { top, bottom, left, right } = one.getBoundingClientRect();
    return { top, bottom, left, right };
  });

/**
 * Nora makes a choice on Rank, by pointer or by keyboard, from where she stands at the page's
 * foot, and the board above it comes or goes: the pill she chose stands where it stood in the
 * window, the toast comes up clear of it, and the keyboard stays on it, 96 pixels clear of the
 * window's foot.
 */
async function choosesInPlace(page: Page, name: 'Show me' | 'Leave me off', way: string) {
  const pill = choice(page, name);
  const other = choice(page, name === 'Show me' ? 'Leave me off' : 'Show me');
  if (way === 'keyboard') await other.focus();
  const before = await boxOf(pill);
  await stopClock(page);
  if (way === 'keyboard') await other.press(name === 'Show me' ? 'ArrowLeft' : 'ArrowRight');
  else await pill.click();
  const said = page
    .getByRole('status')
    .getByText(name === 'Show me' ? 'You are on Rank.' : 'You left Rank.', { exact: true });
  await expect(said).toBeVisible();
  await expect(closeUp(pill)).toBeChecked();
  await expect(pill).toBeFocused();
  const after = await boxOf(pill);
  const toast = await boxOf(said.locator('..'));
  const view = page.viewportSize() ?? desktop;
  const at = `${view.width}, ${way}, ${name}`;
  expect(
    Math.abs(after.top - before.top),
    `${at}: where it stood, ${before.top}`,
  ).toBeLessThanOrEqual(1);
  expect(after.top, `${at}: in the window`).toBeGreaterThanOrEqual(0);
  expect(after.bottom, `${at}: 96 clear of its foot`).toBeLessThanOrEqual(view.height - 96);
  const covered =
    after.left < toast.right &&
    toast.left < after.right &&
    after.top < toast.bottom &&
    toast.top < after.bottom;
  expect(covered, `${at}: clear of the toast`).toBe(false);
  await page.clock.resume();
}

test('Her choice on Rank stays where it stands in the window as the board above it comes and goes @phone', async ({
  page,
  busy: gamma,
}) => {
  for (const size of [narrowest, desktop])
    for (const way of ['pointer', 'keyboard']) {
      await page.setViewportSize(size);
      await openRank(page, gamma);
      await expect(rows(page, 'Top ten this week')).toHaveCount(10);
      // She has read the board down to its foot, where her choice is.
      await page.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
      });
      await test.step(`At ${size.width}, by ${way}, she leaves Rank: her choice stays under her`, async () => {
        await choosesInPlace(page, 'Leave me off', way);
        await expect(list(page, 'Top ten this week')).toHaveCount(0);
      });
      await test.step(`At ${size.width}, by ${way}, she comes back: the board returns above her choice`, async () => {
        await choosesInPlace(page, 'Show me', way);
        await expect(rows(page, 'Top ten this week')).toHaveCount(10);
      });
    }
});

test('Rank is marked in the navigation, and the keyboard stays on the way that led there', async ({
  page,
}) => {
  const { gamma } = await gammaOf(page);
  await gamma.signInAs('nora');
  await page.goto(`/${gamma.slug}/home`);
  const rank = page.getByRole('navigation', { name: 'Places' }).getByRole('link', { name: 'Rank' });
  await rank.press('Enter');
  await expect(title(page, 'Rank')).toBeVisible();
  await expect(closeUp(rank)).toHaveAttribute('aria-current', 'page');
  await expect(rank).toBeFocused();
  await tab(page, 'Last week').click();
  await expect(tab(page, 'Last week')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Nobody had a place last week.')).toBeVisible();
  // Nobody has a place this week: “Find a task” opens Board, with the keyboard on its title.
  await tab(page, 'This week').click();
  await page.getByRole('button', { name: 'Find a task' }).press('Enter');
  await expect(title(page, 'Board')).toBeFocused();
});
