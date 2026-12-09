import { randomUUID } from 'node:crypto';
import { addDays, dateIn, dayOfDate, meSchema } from '@nucleate/shared';
import { rankSchema } from '@nucleate/shared/rank';
import { expect, type Locator, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, caption, closeUp } from './support/evidence';
import { stopClock, title } from './support/focus';
import { gammaWith, type Who } from './support/gamma';
import { holdAnswers } from './support/keyboard';
import { misfits } from './support/measure';
import { returnToMemberTab } from './support/member-tab';

// Story 8.4, "Run a season": a lead starts and ends a season of Rank with a name and dates, and
// Rank has a Season tab. Each test makes a Gamma of its own, whose people earn XP by a lead's
// correction, the quickest XP to give through the API. A browser test never moves the server's
// clock: Gamma is put on a zone of a whole hour where it is about noon now, so that its midnights
// stand eleven hours and more from the test at any hour of any day, and days pass by letting them
// pass for the whole chapter. The days a season runs between are said by the product's one date
// helper, as the page says them; everything else is said in the test's own words. What focus time
// earns is left out of a season, which a Worker test proves for everything another member or a
// lead reads, live or kept (`apps/worker/src/api/seasons.test.ts`).

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const seedToken = { Authorization: `Bearer ${readSettings().SEED_TOKEN ?? ''}` };
const narrowest = { width: 320, height: 568 };
const desktop = { width: 1440, height: 900 };

/** A zone of a whole hour from UTC where it is noon or just after now. */
function noonZone() {
  const ahead = 12 - new Date().getUTCHours();
  return ahead === 0 ? 'Etc/GMT' : `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`;
}

/** Who is signed in, by their id in Gamma. */
const idOf = async (gamma: Gamma, who: string) => {
  await gamma.signInAs(who);
  return meSchema.parse(await (await gamma.send('GET', `${gamma.at}/me`)).json()).member.id;
};

/**
 * Gamma with Carl and Nora, members, on a zone where it is about noon; its day and the day as the
 * page says it. The page is Greta's.
 */
async function gammaOf(page: Page) {
  const gamma = await gammaWith(page, { carl: 'member', nora: 'member' });
  const ids: Record<string, string> = {};
  for (const who of ['carl', 'nora'] as Who[]) ids[who] = await idOf(gamma, who);
  const zone = noonZone();
  await gamma.signInAs('greta');
  await gamma.send('PATCH', `${gamma.at}/settings`, { timeZone: zone });
  const today = dateIn(new Date(), zone);
  return { gamma, ids, today, said: (date: string) => dayOfDate(date, zone) };
}

/** The XP Greta gives a member, without the page, as her correction page would. */
async function given(gamma: Gamma, member: string, xp: number) {
  await gamma.signInAs('greta');
  const at = `${gamma.at}/people/${member}/xp-corrections/${randomUUID()}`;
  await gamma.send('PUT', at, { xp, reason: 'Ran the stand at the fair' });
}

/** A season Greta starts, without the page, as her page would: its id. */
async function started(gamma: Gamma, name: string, first: string) {
  await gamma.signInAs('greta');
  const id = randomUUID();
  await gamma.send('POST', `${gamma.at}/rank/seasons`, {
    id,
    name,
    first,
    last: addDays(first, 30),
  });
  return id;
}

/** Lets days pass for the whole of Gamma: every moment and day it keeps moves back by as much. */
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

const tab = (page: Page, name: 'This week' | 'Last week' | 'Season') =>
  page.getByRole('tab', { name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** The menu of Gamma's seasons, and the one it shows. */
const seasonMenu = (page: Page) =>
  page.getByRole('combobox', { name: 'Which season', exact: true });
const shownSeason = (page: Page) => seasonMenu(page).locator('option:checked');
const rows = (page: Page, name: string) =>
  page.getByRole('list', { name, exact: true }).getByRole('listitem');
const yours = (page: Page, name: 'You this season' | 'You in the season' | 'You this week') =>
  page.getByRole('group', { name, exact: true });

/**
 * What a part says, as a person reads it: its words one after another, without what is hidden
 * from a screen reader (a photo's letters), each of several things as one line.
 */
async function reads(thing: Locator, words: string | string[]) {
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
  if (Array.isArray(words)) await expect.poll(read).toEqual(words);
  else await expect.poll(async () => (await read()).join(' | ')).toBe(words);
}

/**
 * AC2's start, made without the page: Autumn push, in which Greta gave Carl 60 XP and Nora 40,
 * ended by Greta; then Winter push, started the same day, in which Carl has 10 so far. Some twenty
 * requests, none of them the criterion: a fixture with time of its own (`docs/TEST_STRATEGY.md`,
 * section 2). The page is Carl's.
 */
async function twoSeasons(page: Page) {
  const { gamma, ids, today } = await gammaOf(page);
  const autumn = await started(gamma, 'Autumn push', today);
  await given(gamma, ids.carl ?? '', 60);
  await given(gamma, ids.nora ?? '', 40);
  await gamma.send('POST', `${gamma.at}/rank/seasons/${autumn}/end`);
  await started(gamma, 'Winter push', today);
  await given(gamma, ids.carl ?? '', 10);
  await gamma.signInAs('carl');
  return { gamma, ids };
}

const test = base.extend<{ seasons: Awaited<ReturnType<typeof twoSeasons>> }>({
  seasons: [async ({ page }, use) => use(await twoSeasons(page)), { timeout: 60_000 }],
});

test('AC1: as a lead, I can start and end a season with a name and dates, and Rank has a Season tab @phone', async ({
  page,
}) => {
  const { gamma, today, said } = await gammaOf(page);
  const last = addDays(today, 30);

  await test.step('Rank has a Season tab, beside this week and last week', async () => {
    await openRank(page, gamma);
    await reads(closeUp(page.getByRole('tab')), ['This week', 'Last week', 'Season']);
  });
  await test.step('No season yet: Greta, a lead, can start one', async () => {
    await tab(page, 'Season').click();
    const none = page.getByText('A season’s board appears here once a lead starts one.');
    await expect(closeUp(none)).toBeVisible();
    await expect(closeUp(button(page, 'Start a season'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She gives the season a name', async () => {
    await button(page, 'Start a season').click();
    await expect(title(page, 'Start a season')).toBeFocused();
    await page.getByLabel('Name', { exact: true }).fill('Spring push');
    await expect(closeUp(page.getByLabel('Name', { exact: true }))).toHaveValue('Spring push');
  });
  await test.step('And its first day, today, and its last, a month on', async () => {
    await page.getByLabel('First day', { exact: true }).fill(today);
    await page.getByLabel('Last day', { exact: true }).fill(last);
    await expect(closeUp(page.getByLabel('First day', { exact: true }))).toHaveValue(today);
    await expect(closeUp(page.getByLabel('Last day', { exact: true }))).toHaveValue(last);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She starts it: “Season started.”', async () => {
    await stopClock(page);
    await button(page, 'Start season').click();
    await expect(closeUp(page.getByText('Season started.', { exact: true }))).toBeVisible();
    await expect(tab(page, 'Season')).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'Season')).toBeFocused();
  });
  await page.clock.resume();
  await test.step('Rank’s Season tab shows it, from today to its last day', async () => {
    await expect(closeUp(shownSeason(page))).toHaveText('Spring push');
    await expect(
      closeUp(page.getByText(`${said(today)} to ${said(last)}`, { exact: true })),
    ).toBeVisible();
  });
  await test.step('Nora, a member, has the Season tab too, with nothing to end it with', async () => {
    await gamma.signInAs('nora');
    await openRank(page, gamma);
    await tab(page, 'Season').click();
    await expect(closeUp(shownSeason(page))).toHaveText('Spring push');
    await reads(closeUp(yours(page, 'You this season')), '0 XP this season');
    await expect(button(page, 'End season')).toHaveCount(0);
  });
  await test.step('Greta ends it: Rank asks first, since it cannot be undone', async () => {
    await gamma.signInAs('greta');
    await openRank(page, gamma);
    await tab(page, 'Season').click();
    await button(page, 'End season').click();
    const sheet = page.getByRole('dialog');
    await expect(closeUp(sheet.getByRole('heading', { name: 'End Spring push?' }))).toBeVisible();
    await expect(
      closeUp(
        sheet.getByText(
          'Its final board is kept as it stands, and the next season starts at zero. This cannot be undone.',
        ),
      ),
    ).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Cancel' })).toBeFocused();
  });
  await test.step('She ends it: “Season ended.”', async () => {
    await stopClock(page);
    await page.getByRole('dialog').getByRole('button', { name: 'End season' }).click();
    await expect(closeUp(page.getByText('Season ended.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();
  await test.step('Ended today: its final board is kept, and she can start the next', async () => {
    const ended = `${said(today)} to ${said(today)} · Final board`;
    await expect(closeUp(page.getByText(ended, { exact: true }))).toBeVisible();
    await expect(button(page, 'Start a season')).toBeFocused();
  });
});

test('AC2: when a season ends its final board is kept, the next season starts at zero, and levels carry on @phone', async ({
  page,
  seasons: { gamma, ids },
}) => {
  const final = ['1st Carl Example You · 60 XP', '2nd Nora Example 40 XP'];
  const autumn = async () => {
    await tab(page, 'Season').click();
    await seasonMenu(page).selectOption({ label: 'Autumn push' });
  };
  await test.step('Carl opens Rank’s Season tab: Winter push has begun, and he has 10 XP of it', async () => {
    await openRank(page, gamma);
    await tab(page, 'Season').click();
    await expect(closeUp(shownSeason(page))).toHaveText('Winter push');
    await reads(closeUp(yours(page, 'You this season')), '10 XP this season 1st Your place');
  });
  await test.step('It started at zero: of Autumn push’s 60 and 40, nothing came with them', async () => {
    await reads(closeUp(rows(page, 'Top ten this season')), ['1st Carl Example You · 10 XP']);
  });
  await test.step('Autumn push, which ended, keeps its final board', async () => {
    await autumn();
    await reads(closeUp(rows(page, 'Final top ten')), final);
  });
  await test.step('And Carl’s own figures of it: 60 XP, first', async () => {
    await reads(closeUp(yours(page, 'You in the season')), '60 XP in the season 1st Your place');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Days pass and Nora earns 100 XP more: the final board stays as it ended', async () => {
    await daysPass(page, gamma, 2);
    await given(gamma, ids.nora ?? '', 100);
    await gamma.signInAs('carl');
    await openRank(page, gamma);
    await autumn();
    await reads(closeUp(rows(page, 'Final top ten')), final);
  });
  await test.step('His level carries on from all 70 XP he has: level 2, and 80 XP to level 3', async () => {
    await page.goto(`/${gamma.slug}/profile`);
    const level = page.getByRole('group', { name: 'Level', exact: true });
    await level.scrollIntoViewIfNeeded();
    await reads(closeUp(level), '2 Level 80 XP to level 3.');
  });
});

test('The season’s page says what is wrong under its field, and a first day the chapter’s calendar has passed @phone', async ({
  page,
}) => {
  const { gamma, today } = await gammaOf(page);
  await page.goto(`/${gamma.slug}/seasons/new`);
  await expect(title(page, 'Start a season')).toBeVisible();
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await expect(field('First day')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);

  await test.step('No name: it is said under its field, and the keyboard is on the name', async () => {
    await field('Last day').fill('');
    await button(page, 'Start season').click();
    await expect(closeUp(page.getByText('Give the season a name.'))).toBeVisible();
    await expect(field('Name')).toBeFocused();
  });
  await test.step('No last day: it is said under that field too', async () => {
    const said = page.getByText('Choose a last day on or after the first, within a year.');
    await said.scrollIntoViewIfNeeded();
    await expect(closeUp(said)).toBeVisible();
  });
  await test.step('A first day that has passed, by Gamma’s calendar: the server says so there', async () => {
    await field('Name').fill('Spring push');
    await field('First day').fill(addDays(today, -1));
    await field('Last day').fill(addDays(today, 30));
    await button(page, 'Start season').click();
    await expect(
      closeUp(page.getByText('That day has passed. Choose today or later.')),
    ).toBeVisible();
    await expect(field('First day')).toBeFocused();
  });
  await test.step('A member who comes to its address is told it is for leads', async () => {
    await gamma.signInAs('nora');
    await page.reload();
    await expect(
      closeUp(page.getByRole('heading', { name: 'This page is for leads' })),
    ).toBeVisible();
    await expect(page.getByLabel('Name', { exact: true })).toHaveCount(0);
  });
});

/**
 * A device whose date is not Gamma's: thirteen hours from Gamma's noon, past its midnight one way
 * or the other, so that a page that took the device's date for the first day would be a day out.
 */
function anotherDay() {
  const gamma = 12 - new Date().getUTCHours();
  const device = gamma <= 1 ? gamma + 13 : gamma - 13;
  return `Etc/GMT${device > 0 ? '-' : '+'}${Math.abs(device)}`;
}

test.describe('On a device whose date is not the chapter’s', () => {
  test.use({ timezoneId: anotherDay() });

  test('An emptied first day is said under its field, with the keyboard on it, and the page goes on @phone', async ({
    page,
  }) => {
    const { gamma, today } = await gammaOf(page);
    const thrown: string[] = [];
    page.on('pageerror', ({ message }) => thrown.push(message));
    await page.goto(`/${gamma.slug}/seasons/new`);
    await expect(title(page, 'Start a season')).toBeVisible();
    const field = (name: string) => page.getByLabel(name, { exact: true });
    await test.step('The first day is Gamma’s today, by its calendar, not the device’s', async () => {
      await expect(closeUp(field('First day'))).toHaveValue(today);
    });
    await test.step('She empties it and starts: “Choose the first day.” under it, the keyboard on it', async () => {
      await field('Name').fill('Spring push');
      await field('First day').fill('');
      await field('Last day').fill(addDays(today, 30));
      await button(page, 'Start season').click();
      await expect(closeUp(page.getByText('Choose the first day.', { exact: true }))).toBeVisible();
      await expect(field('First day')).toBeFocused();
      expect(thrown).toEqual([]);
    });
    await test.step('She chooses today again: the season starts', async () => {
      await field('First day').fill(today);
      await stopClock(page);
      await button(page, 'Start season').click();
      await expect(closeUp(page.getByText('Season started.', { exact: true }))).toBeVisible();
    });
    await page.clock.resume();
  });

  test('Start pressed before the chapter’s today is known keeps no empty first day: today comes, and starts @phone', async ({
    page,
  }) => {
    const { gamma, today } = await gammaOf(page);
    const held = await holdAnswers(page, `**/api/c/${gamma.slug}/rank`);
    await page.goto(`/${gamma.slug}/seasons/new`);
    await expect(title(page, 'Start a season')).toBeVisible();
    await held.requested;
    const field = (name: string) => page.getByLabel(name, { exact: true });
    const missing = page.getByText('Choose the first day.', { exact: true });
    await test.step('Gamma’s today not known yet, she starts: “Choose the first day.”', async () => {
      await field('Name').fill('Spring push');
      await field('Last day').fill(addDays(today, 30));
      await button(page, 'Start season').click();
      await expect(closeUp(missing)).toBeVisible();
    });
    await test.step('Gamma answers: the first day is its today, and nothing is said against it', async () => {
      held.answer(true);
      await expect(closeUp(field('First day'))).toHaveValue(today);
      await expect(missing).toHaveCount(0);
    });
    await test.step('She starts again: the season starts', async () => {
      await stopClock(page);
      await button(page, 'Start season').click();
      await expect(closeUp(page.getByText('Season started.', { exact: true }))).toBeVisible();
    });
    await page.clock.resume();
    await page.unroute(`**/api/c/${gamma.slug}/rank`);
  });
});

test('A start that got no answer, changed and sent again later, starts the season now written @phone', async ({
  page,
}) => {
  const { gamma, today } = await gammaOf(page);
  const field = (name: string) => page.getByLabel(name, { exact: true });
  await page.goto(`/${gamma.slug}/seasons/new`);
  await expect(field('First day')).toHaveValue(today);
  await test.step('Spring push reaches the server, and its answer is lost: “No answer. Start it again.”', async () => {
    await field('Name').fill('Spring push');
    await field('Last day').fill(addDays(today, 30));
    await page.route('**/rank/seasons', async (route) => {
      await route.fetch();
      await route.abort();
    });
    await stopClock(page);
    await button(page, 'Start season').click();
    await expect(
      closeUp(page.getByText('No answer. Start it again.', { exact: true })),
    ).toBeVisible();
    await page.unroute('**/rank/seasons');
  });
  await page.clock.resume();
  // Spring push did start, and ends, before Greta comes back to what her page kept.
  const rank = rankSchema.parse(await (await gamma.send('GET', `${gamma.at}/rank`)).json());
  await gamma.send('POST', `${gamma.at}/rank/seasons/${rank.seasons[0]?.id ?? ''}/end`);
  await test.step('She names it Summer push and starts it: it starts, as now written', async () => {
    await field('Name').fill('Summer push');
    await stopClock(page);
    await button(page, 'Start season').click();
    await expect(closeUp(page.getByText('Season started.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();
  await test.step('Rank’s Season tab shows Summer push, and Spring push under it', async () => {
    await expect(shownSeason(page)).toHaveText('Summer push');
    await reads(seasonMenu(page).locator('option'), ['Summer push', 'Spring push']);
    // The menu says it: its choices are in it, which the window does not draw apart.
    await expect(closeUp(seasonMenu(page))).toBeVisible();
  });
});

test('The name’s field says how long a name may be @phone', async ({ page }) => {
  const { gamma } = await gammaOf(page);
  await page.goto(`/${gamma.slug}/seasons/new`);
  const name = page.getByLabel('Name', { exact: true });
  await expect(name).toHaveAccessibleDescription(
    'One line of 40 letters at most, such as Spring 2027.',
  );
  await expect(
    closeUp(page.getByText('One line of 40 letters at most, such as Spring 2027.')),
  ).toBeVisible();
});

test('A season not begun yet says when it starts, with no way to work for it yet, and End season at its left @phone', async ({
  page,
}) => {
  const { gamma, today, said } = await gammaOf(page);
  const first = addDays(today, 3);
  await started(gamma, 'Spring push', first);
  await openRank(page, gamma);
  await tab(page, 'Season').click();
  await test.step('Nobody can have a place before its first day: it says when that is', async () => {
    await expect(
      closeUp(
        page.getByText(`The board fills from ${said(first)}, its first day.`, { exact: true }),
      ),
    ).toBeVisible();
    await expect(button(page, 'Find a task')).toHaveCount(0);
  });
  await test.step('End season stands at the left of the card, as its menu does', async () => {
    const end = await boxOf(button(page, 'End season'));
    const menu = await boxOf(seasonMenu(page));
    expect(Math.abs(end.left - menu.left)).toBeLessThanOrEqual(1);
    await expect(closeUp(button(page, 'End season'))).toBeVisible();
  });
});

test('A running season with nobody placed gives a lead End season alone, at its left, and a member Find a task @phone', async ({
  page,
}) => {
  const { gamma, today } = await gammaOf(page);
  await started(gamma, 'Spring push', today);
  await openRank(page, gamma);
  await tab(page, 'Season').click();
  const nobody = page.getByText('Nobody has a place this season yet.', { exact: true });
  await test.step('A lead: nobody has a place yet, and her one move is End season', async () => {
    await expect(closeUp(nobody)).toBeVisible();
    await expect(button(page, 'Find a task')).toHaveCount(0);
    const end = await boxOf(button(page, 'End season'));
    const menu = await boxOf(seasonMenu(page));
    expect(Math.abs(end.left - menu.left)).toBeLessThanOrEqual(1);
  });
  await test.step('A member: Find a task, under the same words', async () => {
    await gamma.signInAs('carl');
    await openRank(page, gamma);
    await tab(page, 'Season').click();
    await expect(nobody).toBeVisible();
    await expect(closeUp(button(page, 'Find a task'))).toBeVisible();
    await expect(button(page, 'End season')).toHaveCount(0);
  });
});

test('The End season sheet keeps the keyboard inside it, and leaving the window keeps Rank’s tab, season and sheet @phone', async ({
  page,
  seasons: { gamma },
}) => {
  await page.setViewportSize(narrowest);
  await gamma.signInAs('greta');
  await openRank(page, gamma);
  // She goes to another tab of the browser and comes back: Rank is covered until it knows her again.
  const awayAndBack = () =>
    returnToMemberTab(page, {
      url: `**/api/c/${gamma.slug}/rank`,
      covered: async () => {
        await expect(page.getByRole('tablist')).toHaveCount(0);
      },
    });
  await test.step('She reads last week, leaves the window and comes back: last week still', async () => {
    await tab(page, 'Last week').click();
    await awayAndBack();
    await expect(closeUp(tab(page, 'Last week'))).toHaveAttribute('aria-selected', 'true');
    await expect(tab(page, 'Last week')).toBeFocused();
  });
  await test.step('She chooses Autumn push, leaves and comes back: Autumn push still', async () => {
    await tab(page, 'Season').click();
    // As a press on it would, the menu takes the keyboard; choosing alone does not give it.
    await seasonMenu(page).focus();
    await seasonMenu(page).selectOption({ label: 'Autumn push' });
    await awayAndBack();
    await expect(shownSeason(page)).toHaveText('Autumn push');
    await expect(closeUp(seasonMenu(page))).toBeFocused();
  });
  const sheet = page.getByRole('dialog');
  const [end, cancel] = [
    sheet.getByRole('button', { name: 'End season' }),
    sheet.getByRole('button', { name: 'Cancel' }),
  ];
  await test.step('In the sheet that ends Winter push, Tab goes round its two answers', async () => {
    await seasonMenu(page).selectOption({ label: 'Winter push' });
    await button(page, 'End season').click();
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(closeUp(end)).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(cancel).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(end).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(cancel).toBeFocused();
  });
  await test.step('She leaves the window with the sheet open and comes back: it is still open', async () => {
    await awayAndBack();
    await expect(closeUp(sheet.getByRole('heading', { name: 'End Winter push?' }))).toBeVisible();
    await expect(cancel).toBeFocused();
  });
  await test.step('She leaves with the keyboard on End season: back, it is on Cancel', async () => {
    await page.keyboard.press('Tab');
    await expect(end).toBeFocused();
    await awayAndBack();
    await expect(sheet.getByRole('heading', { name: 'End Winter push?' })).toBeVisible();
    expect(await sheet.evaluate((one) => one.matches(':modal'))).toBe(true);
    await expect(closeUp(cancel)).toBeFocused();
  });
  await test.step('Cancel: Winter push runs on, as she left it', async () => {
    await cancel.click();
    await expect(sheet).toHaveCount(0);
    await expect(shownSeason(page)).toHaveText('Winter push');
    await expect(closeUp(button(page, 'End season'))).toBeFocused();
  });
});

test('Leaving with the End season sheet open, a keyboard moved meanwhile closes it and stays where she put it @phone', async ({
  page,
  seasons: { gamma },
}) => {
  await page.setViewportSize(narrowest);
  await gamma.signInAs('greta');
  await openRank(page, gamma);
  await tab(page, 'Season').click();
  const sheet = page.getByRole('dialog');
  const board = page.getByRole('navigation', { name: 'Places' }).getByRole('link', {
    name: 'Board',
  });
  await test.step('She asks to end Winter push: the sheet, with the keyboard on Cancel', async () => {
    await button(page, 'End season').click();
    await expect(closeUp(sheet.getByRole('button', { name: 'Cancel' }))).toBeFocused();
  });
  await test.step('She leaves the window, and puts the keyboard on Board before Rank is back', async () => {
    await returnToMemberTab(page, {
      url: `**/api/c/${gamma.slug}/rank`,
      covered: async () => {
        await expect(page.getByRole('tablist')).toHaveCount(0);
      },
      whileHeld: async () => {
        await board.focus();
        await expect(board).toBeFocused();
      },
    });
    await expect(shownSeason(page)).toHaveText('Winter push');
    await expect(sheet).toHaveCount(0);
    await expect(closeUp(board)).toBeFocused();
  });
  await test.step('Enter takes her to the board, and Winter push runs on', async () => {
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/board`));
    await page.goBack();
    await tab(page, 'Season').click();
    // At 320 it stands under the fold, behind the navigation.
    await button(page, 'End season').scrollIntoViewIfNeeded();
    await expect(closeUp(button(page, 'End season'))).toBeVisible();
  });
});

/**
 * How a menu shows a choice longer than itself: whether the choice's words, in the menu's own
 * type, are wider than the room inside its edges, and how the browser ends what does not fit. A
 * native menu clips its own words whatever its style, and reports no width of them, so the words
 * are measured apart.
 */
const cutOf = (menu: Locator) =>
  menu.evaluate((one: HTMLSelectElement) => {
    const style = getComputedStyle(one);
    const words = document.createElement('span');
    words.style.font = style.font;
    words.style.whiteSpace = 'pre';
    words.style.position = 'absolute';
    words.textContent = one.selectedOptions[0]?.textContent ?? '';
    document.body.append(words);
    const wide = words.getBoundingClientRect().width;
    words.remove();
    const room = one.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return { overflows: wide > room, ends: style.textOverflow };
  });

/** Where a thing stands in the window. */
const boxOf = (thing: Locator) =>
  thing.evaluate((one) => {
    const { top, bottom, left, right, height } = one.getBoundingClientRect();
    return { top, bottom, left, right, height };
  });

/**
 * Opens Rank with its answer held, as `how` opens it, and measures that nothing moves when the
 * answer comes: the card that waits stands where Rank's card stands and reaches down as far as
 * the thing it waits for, the member's own figures of the week, or the tabs where Rank opens on
 * its season, whose shape is not known until it answers.
 */
async function opensInItsRoom(
  page: Page,
  gamma: Gamma,
  size: typeof desktop,
  state: string,
  onSeason: boolean,
) {
  await page.setViewportSize(size);
  if (onSeason) {
    await page.goto(`/${gamma.slug}/seasons/new`);
    await expect(title(page, 'Start a season')).toBeVisible();
  }
  const held = await holdAnswers(page, `**/api/c/${gamma.slug}/rank`);
  if (onSeason) await button(page, 'Cancel').click();
  else {
    // A page of its own: one opened at the address it stands at is reloaded, with its state.
    await page.goto('about:blank');
    await page.goto(`/${gamma.slug}/rank`);
  }
  await held.requested;
  const waiting = page.locator('main [aria-busy="true"]');
  await expect(waiting).toHaveCount(1);
  const waited = await waiting.evaluate((card) => {
    const box = card.getBoundingClientRect();
    const end = card.lastElementChild?.getBoundingClientRect().bottom ?? 0;
    return { top: box.top, reach: end - box.top };
  });
  held.answer(true);
  const until = onSeason
    ? page.getByRole('tablist')
    : yours(page, 'You this week').getByText('XP this week', { exact: true });
  await expect(until).toBeVisible();
  const card = page.locator('main [class*="rounded-card"]').first();
  const top = await card.evaluate((one) => one.getBoundingClientRect().top);
  const end = await until.evaluate((one) => one.getBoundingClientRect().bottom);
  const at = `${size.width}, ${state}, ${onSeason ? 'on its season' : 'on this week'}`;
  expect(Math.abs(waited.top - top), `${at}: Rank’s card`).toBeLessThanOrEqual(1);
  expect(
    Math.abs(waited.reach - (end - top)),
    `${at}: down to what it waits for`,
  ).toBeLessThanOrEqual(1);
  if (onSeason) await expect(tab(page, 'Season')).toBeFocused();
  await page.unroute(`**/api/c/${gamma.slug}/rank`);
}

/**
 * Rank opened the one way in each state of a season, at 320 and at 1440: no season yet, a running
 * one, an ended one, and Greta off Rank. Its last opening is left on the screen, as `then` checks.
 */
async function inEveryState(page: Page, onSeason: boolean) {
  const { gamma, ids, today } = await gammaOf(page);
  const measured = async (state: string) => {
    for (const size of [narrowest, desktop])
      await opensInItsRoom(page, gamma, size, state, onSeason);
  };
  await gamma.signInAs('greta');
  await measured('no season yet');
  if (onSeason)
    await expect(
      page.getByText('A season’s board appears here once a lead starts one.'),
    ).toBeVisible();
  const spring = await started(gamma, 'Spring push', today);
  await given(gamma, ids.carl ?? '', 30);
  await measured('a running season');
  if (onSeason) await expect(rows(page, 'Top ten this season')).toHaveCount(1);
  await gamma.send('POST', `${gamma.at}/rank/seasons/${spring}/end`);
  await measured('an ended season');
  if (onSeason) await expect(rows(page, 'Final top ten')).toHaveCount(1);
  await gamma.send('PUT', `${gamma.at}/rank/choice`, { takingPart: false });
  await measured('off Rank');
}

test('Nothing on Rank moves as it opens on this week, with no season, a running one, an ended one, or off Rank @phone', async ({
  page,
}) => {
  await inEveryState(page, false);
  await reads(yours(page, 'You this week'), '0 XP this week Only you see your XP here.');
});

test('Nothing on Rank moves as it opens on its season, with no season, a running one, an ended one, or off Rank @phone', async ({
  page,
}) => {
  await inEveryState(page, true);
  await reads(yours(page, 'You in the season'), '0 XP in the season Only you see your XP here.');
});

test('A third tab fits the narrowest phone and moves neither week, and a long season’s name is cut on its line @phone', async ({
  page,
}) => {
  const { gamma, ids, today } = await gammaOf(page);
  const long = 'Konstantinopoulou Autumn Push Of Example';
  await started(gamma, long, today);
  await given(gamma, ids.nora ?? '', 20);
  await gamma.signInAs('nora');
  for (const size of [narrowest, desktop]) {
    await page.setViewportSize(size);
    await openRank(page, gamma);
    const before = await Promise.all(
      (['This week', 'Last week', 'Season'] as const).map((name) => boxOf(tab(page, name))),
    );
    await tab(page, 'Season').click();
    const after = await Promise.all(
      (['This week', 'Last week', 'Season'] as const).map((name) => boxOf(tab(page, name))),
    );
    const [week, lastWeek, season] = after;
    expect(after, `${size.width}: the tabs stay where they stand`).toEqual(before);
    for (const one of after)
      expect(one.height, `${size.width}: a 44 pixel target`).toBeGreaterThanOrEqual(44);
    // The two weeks share the first line; at 320 the season starts a second under them.
    expect(week?.top).toBe(lastWeek?.top);
    if (size === narrowest) expect(season?.top).toBeGreaterThan(week?.bottom ?? 0);
    else expect(season?.top).toBe(week?.top);
    await expect(shownSeason(page)).toHaveText(long);
    const menu = await boxOf(seasonMenu(page));
    expect(menu.height).toBeGreaterThanOrEqual(44);
    expect(await misfits(page), `${size.width} wide`).toEqual([]);
    if (size === narrowest)
      await test.step('At 320 the long name is wider than its menu, and ends in an ellipsis', async () => {
        expect(await cutOf(seasonMenu(page))).toEqual({ overflows: true, ends: 'ellipsis' });
        await expect(closeUp(seasonMenu(page))).toBeVisible();
      });
  }
  await caption(
    page,
    'Three tabs, each 44 pixels high, and the season’s long name within its menu',
  );
  await expectNoAccessibilityViolations(page);
});
