import {
  accents,
  dayOf,
  outboxSchema,
  peopleSchema,
  timeOfDay,
  type Role,
  type SettingsChange,
} from '@nucleate/shared';
import { chapterSettingsSchema } from '@nucleate/shared/settings-history';
import { expect, type Cookie, type Locator, type Page } from '@playwright/test';
import { freshMark } from '../scripts/lib/fresh-mark.mjs';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { asRgb, contrast, focusRingOf, misfits } from './support/measure';

// Each test changes the settings of a chapter of its own, started as `pnpm chapter:create` starts
// one: a reset of the demo data, which another spec asks for while this one runs, takes Alpha's
// settings back to what a chapter starts with. Its people join by their own invitation, read from
// the local app's outbox, and say their name as their first screen would.
const { SEED_TOKEN, OPERATOR_TOKEN } = readSettings();
const bearer = (token = '') => ({ Authorization: `Bearer ${token}` });
const ownPage = () => ({ Origin: test.info().project.use.baseURL ?? '' });
const names = { greta: 'Greta Example', nora: 'Nora Example', carl: 'Carl Example' };
type Who = keyof typeof names;
const noProfile = { line: '', work: '', skills: [], wants: [], timeZone: null, showEmail: false };

/**
 * Starts Gamma with Greta, its lead, and whoever else is named, each in their role, and signs the
 * page in as Greta. `signInAs` puts the page in the shoes of any of them.
 */
async function gammaWith(page: Page, others: Partial<Record<Who, Role>> = {}, name = 'Gamma') {
  const mark = freshMark();
  const slug = `gamma-${mark}`;
  const at = `/api/c/${slug}`;
  const email = (who: string) => `${who}.${mark}@nucleate.test`;
  const send = async (method: string, path: string, data?: unknown, status = 200) => {
    const sent = await page.request.fetch(path, { method, headers: ownPage(), data });
    expect(sent.status(), `${method} ${path}`).toBe(status);
    return sent;
  };
  const started = await page.request.post('/api/operator/chapters', {
    headers: bearer(OPERATOR_TOKEN),
    data: { name, slug, country: 'DK', lead: email('greta') },
  });
  expect(started.status()).toBe(201);
  const signedIn = new Map<string, Cookie[]>();
  const join = async (who: Who) => {
    await page.context().clearCookies();
    const outbox = await page.request.get(`/api/demo/outbox?to=${email(who)}`, {
      headers: bearer(SEED_TOKEN),
    });
    const token = outboxSchema.parse(await outbox.json())[0]?.link.split('#')[1];
    await send('POST', '/api/invitation', { token });
    await send('PUT', `${at}/me`, { ...noProfile, name: names[who] });
    signedIn.set(who, await page.context().cookies());
  };
  const signInAs = async (who: Who) => {
    await page.context().clearCookies();
    await page.context().addCookies(signedIn.get(who) ?? []);
  };
  await join('greta');
  const people = Object.entries(others).map(([who, role]) => ({ email: email(who), role }));
  if (people.length > 0) await send('POST', `${at}/invitations`, { people }, 201);
  for (const who of Object.keys(others) as Who[]) await join(who);
  await signInAs('greta');
  return {
    slug,
    signInAs,
    send,
    /** Changes settings as whoever is signed in, as their page would. */
    change: (change: SettingsChange) => send('PATCH', `${at}/settings`, change),
    kept: async () =>
      chapterSettingsSchema.parse(await (await send('GET', `${at}/settings`)).json()),
    idOf: async (who: Who) => {
      const { people: listed } = peopleSchema.parse(
        await (await send('GET', `${at}/people`)).json(),
      );
      return listed.find((person) => person.name === names[who])?.id ?? '';
    },
  };
}

const more = (page: Page) => page.getByRole('button', { name: 'More' });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'More' });
const title = (page: Page, words: string) => page.getByRole('heading', { level: 1, name: words });
const save = (page: Page) => page.getByRole('button', { name: 'Save changes' });
const accent = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
const history = (page: Page) => page.getByRole('list', { name: 'History' });
const chosenIn = (select: Locator) => select.locator('option:checked');

/** Opens Gamma's settings and waits until the form has the chapter's answer. */
async function openSettings(page: Page, slug: string) {
  await page.goto(`/${slug}/settings`);
  await expect(page.getByLabel('Chapter name')).toBeVisible();
}

/** Loads the page anew, and waits for the form: while it is asked for, its room is kept by a form nobody sees. */
async function reloaded(page: Page) {
  await page.reload();
  await expect(page.getByLabel('Chapter name')).toBeVisible();
}

/** Saves, and waits for the server's answer: the button is no longer under way. */
async function saved(page: Page) {
  await save(page).click();
  await expect(page.getByText('Settings saved.')).toBeVisible();
}

test('AC1: as a lead, I set the chapter’s name, time zone, the day the week starts and an accent', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const name = page.getByLabel('Chapter name');
  const zone = page.getByLabel('Time zone');
  const weekStart = page.getByLabel('Week starts on');
  const swatches = page.getByRole('radiogroup', { name: 'Accent' });
  const unsaved = page.getByRole('form').getByRole('status');

  await test.step('Behind More, Gamma’s lead is offered Settings', async () => {
    await page.goto(`/${gamma.slug}/home`);
    await more(page).click();
    await expect(closeUp(sheet(page).getByRole('link', { name: 'Settings' }))).toBeVisible();
  });
  await test.step('She opens it: the name, Gamma, and her device’s time zone, not saved yet', async () => {
    await sheet(page).getByRole('link', { name: 'Settings' }).click();
    await expect(page).toHaveURL(`/${gamma.slug}/settings`);
    await expect(title(page, 'Settings')).toBeVisible();
    await expect(closeUp(name)).toHaveValue('Gamma');
    // This browser is on UTC, which is also where a chapter starts.
    await expect(chosenIn(closeUp(zone))).toHaveText(/^UTC \(GMT/);
    await expect(page.getByText('Not saved yet: this is your device’s time zone.')).toBeVisible();
    await expect(unsaved).toHaveText('Not saved yet: the time zone.');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('A chapter’s week starts on Monday', async () => {
    await swatches.scrollIntoViewIfNeeded();
    await expect(chosenIn(closeUp(weekStart))).toHaveText('Monday');
  });
  await test.step('Its accent is the brand green, one of four from the palette', async () => {
    await expect(closeUp(swatches).getByRole('radio')).toHaveCount(4);
    // Red is the colour of an error, and no chapter's accent.
    await expect(swatches.getByText('Red')).toHaveCount(0);
    await expect(
      page.getByText('It colours small details, such as people’s initials.'),
    ).toBeVisible();
    await expect(accent(page, 'Green')).toBeChecked();
  });
  await test.step('Spaces alone are no name: nothing is saved', async () => {
    await name.fill('   ');
    await save(page).click();
    await expect(closeUp(page.getByText('Enter the chapter’s name.'))).toBeVisible();
    await expect(name).toBeFocused();
    expect((await gamma.kept()).history.filter((entry) => 'setting' in entry)).toEqual([]);
  });
  await test.step('She names it Gamma Copenhagen, on Copenhagen’s clock', async () => {
    await name.fill('Gamma Copenhagen');
    // What was said of the name before leaves with it.
    await expect(page.getByText('Enter the chapter’s name.')).toHaveCount(0);
    await zone.selectOption('Europe/Copenhagen');
    await expect(closeUp(name)).toHaveValue('Gamma Copenhagen');
    await expect(chosenIn(closeUp(zone))).toHaveText(/^Copenhagen \(GMT\+[12]\)$/);
  });
  await test.step('She sets the week to start on Sunday', async () => {
    await weekStart.selectOption({ label: 'Sunday' });
    await expect(chosenIn(closeUp(weekStart))).toHaveText('Sunday');
  });
  await test.step('And chooses purple as the accent', async () => {
    // A press on the pill, which is the radio button itself.
    await accent(page, 'Purple').check();
    await expect(closeUp(swatches)).toBeVisible();
    await expect(accent(page, 'Purple')).toBeChecked();
  });
  await test.step('Near Save the page says what is not saved yet: the purple pill is a choice, not the chapter’s accent', async () => {
    await save(page).scrollIntoViewIfNeeded();
    await expect(closeUp(unsaved)).toHaveText(
      'Not saved yet: the chapter’s name, the time zone, the week’s first day and the accent.',
    );
    // Said to a screen reader as it changes, without the keyboard being moved.
    await expect(unsaved).toHaveRole('status');
    expect((await gamma.kept()).settings.accent).toBe('green');
  });
  await test.step('She saves: at once the page speaks of Gamma Copenhagen', async () => {
    await saved(page);
    await expect(unsaved).toHaveText('No changes to save.');
    const says = page.getByText(/^How Gamma Copenhagen works\./);
    await says.scrollIntoViewIfNeeded();
    await expect(closeUp(says)).toBeVisible();
    // The page begins at the window's top, where a caption lies by default.
    await caption(page, 'She saves: at once the page speaks of Gamma Copenhagen', 'bottom');
  });
  await test.step('And her letters at the rail’s foot are on the chapter’s purple, no longer on green', async () => {
    const tint = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--color-purple-tint'),
    );
    const letters = closeUp(more(page)).getByText('GE');
    await expect(letters).toHaveCSS('background-color', asRgb(tint.trim()));
  });
  await test.step('After a reload the name and the time zone are as she set them', async () => {
    await reloaded(page);
    await expect(closeUp(name)).toHaveValue('Gamma Copenhagen');
    await expect(chosenIn(closeUp(zone))).toHaveText(/^Copenhagen/);
    // UTC, which the platform's list of places leaves out, can still be chosen again.
    await expect(zone.locator('option[value="UTC"]')).toHaveCount(1);
    expect((await gamma.kept()).settings).toMatchObject({
      name: 'Gamma Copenhagen',
      timeZone: 'Europe/Copenhagen',
      weekStart: 'sunday',
      accent: 'purple',
    });
  });
  await test.step('So is the week’s first day, Sunday', async () => {
    await swatches.scrollIntoViewIfNeeded();
    await expect(chosenIn(closeUp(weekStart))).toHaveText('Sunday');
  });
  await test.step('And the accent, purple', async () => {
    await expect(closeUp(swatches)).toBeVisible();
    await expect(accent(page, 'Purple')).toBeChecked();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Home says it: she is a lead of Gamma Copenhagen', async () => {
    await page.goto(`/${gamma.slug}/home`);
    await expect(
      closeUp(page.getByText('You are signed in as Greta Example, a lead of Gamma Copenhagen.')),
    ).toBeVisible();
  });
  await test.step('Carl, a member, opens the address: the page is for leads', async () => {
    await gamma.signInAs('carl');
    await page.goto(`/${gamma.slug}/settings`);
    await expect(title(page, 'This page is for leads')).toBeVisible();
    await expect(
      closeUp(
        page.getByText(
          'Only a lead of Gamma Copenhagen can change the chapter’s settings. You are a member.',
        ),
      ),
    ).toBeVisible();
    await expect(page.getByLabel('Chapter name')).toHaveCount(0);
    await gamma.send('GET', `/api/c/${gamma.slug}/settings`, undefined, 403);
    await gamma.send('PATCH', `/api/c/${gamma.slug}/settings`, { name: 'Carl’s own' }, 403);
    await expectNoAccessibilityViolations(page);
    // The card begins at the window's top, where a caption lies by default.
    await caption(page, 'Carl, a member, opens the address: the page is for leads', 'bottom');
  });
  await test.step('Behind More he is offered no Settings', async () => {
    await more(page).click();
    await expect(closeUp(sheet(page).getByRole('link', { name: 'Your profile' }))).toBeVisible();
    await expect(sheet(page).getByRole('link', { name: 'Settings' })).toHaveCount(0);
  });
});

test('AC2: I choose how the leaderboard works: everyone with an opt-out, opt-in, or off', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const leaderboard = page.getByLabel('Leaderboard');

  await test.step('A chapter starts with everyone on the leaderboard, with an opt-out', async () => {
    await openSettings(page, gamma.slug);
    await leaderboard.scrollIntoViewIfNeeded();
    await expect(chosenIn(closeUp(leaderboard))).toHaveText('Everyone, with an opt-out');
    await expect(closeUp(page.getByText('Who is listed on Rank.', { exact: true }))).toBeVisible();
    // One word for the week's ranking wherever the page names it, and none that reads as tasks.
    await expect(page.getByText('Rank starts a new week on this day.')).toBeVisible();
    await expect(page.getByRole('form').getByText(/\bboard\b/i)).toHaveCount(0);
    expect((await gamma.kept()).settings.leaderboard).toBe('opt-out');
  });
  await test.step('The lead is offered three ways: everyone with an opt-out, opt-in, or off', async () => {
    await expect(leaderboard.getByRole('option')).toHaveText([
      'Everyone, with an opt-out',
      'Only members who opt in',
      'Off',
    ]);
    await caption(
      page,
      'Its three choices: “Everyone, with an opt-out”, “Only members who opt in” and “Off”',
    );
  });
  for (const [label, mode] of [
    ['Only members who opt in', 'opt-in'],
    ['Off', 'off'],
    ['Everyone, with an opt-out', 'opt-out'],
  ] as const) {
    await test.step(`She chooses “${label}” and saves: after a reload it is kept`, async () => {
      await leaderboard.selectOption({ label });
      await saved(page);
      await reloaded(page);
      await leaderboard.scrollIntoViewIfNeeded();
      await expect(chosenIn(closeUp(leaderboard))).toHaveText(label);
      expect((await gamma.kept()).settings.leaderboard).toBe(mode);
    });
  }
});

test('AC3: I set the XP for small, medium and large tasks', async ({ page }) => {
  const gamma = await gammaWith(page);
  const xp = page.getByRole('group', { name: 'XP for a finished task' });
  const small = xp.getByLabel('Small task');
  const medium = xp.getByLabel('Medium task');
  const large = xp.getByLabel('Large task');
  const sizes = async (values: [string, string, string]) => {
    await expect(closeUp(small)).toHaveValue(values[0]);
    await expect(closeUp(medium)).toHaveValue(values[1]);
    await expect(large).toHaveValue(values[2]);
  };

  await test.step('A chapter starts with 10 XP for a small task and 25 for a medium one', async () => {
    await openSettings(page, gamma.slug);
    await small.scrollIntoViewIfNeeded();
    await sizes(['10', '25', '50']);
    // What may be entered is said before any mistake.
    await expect(xp.getByText(/A whole number from 1 to 1000; a larger task earns/)).toBeVisible();
  });
  await test.step('And 50 for a large one', async () => {
    await large.scrollIntoViewIfNeeded();
    await expect(closeUp(large)).toHaveValue('50');
  });
  await test.step('A small task may not earn more than a medium one: 40 against 25 is not saved', async () => {
    await small.fill('40');
    await save(page).click();
    await expect(
      closeUp(xp.getByText('A medium task earns at least as much as a small one.')),
    ).toBeVisible();
    await expect(medium).toBeFocused();
    expect((await gamma.kept()).history).toEqual([]);
  });
  await test.step('Half an XP is no XP: she is told what to enter, and nothing is saved', async () => {
    await small.fill('7.5');
    await save(page).click();
    await expect(closeUp(xp.getByText('Enter a whole number from 1 to 1000.'))).toBeVisible();
    await expect(small).toBeFocused();
    // What was said of the order was said of the 40, and has left with it.
    await expect(xp.getByText('A medium task earns at least as much as a small one.')).toHaveCount(
      0,
    );
    expect((await gamma.kept()).settings.xpSmall).toBe(10);
  });
  await test.step('Nor is nothing, a word, or more than 1000', async () => {
    for (const [field, typed] of [
      [small, '0'],
      [medium, 'ten'],
      [large, '1001'],
    ] as const) {
      await field.fill(typed);
    }
    await save(page).click();
    await expect(xp.getByText('Enter a whole number from 1 to 1000.')).toHaveCount(3);
    await expect(
      closeUp(xp.getByText('Enter a whole number from 1 to 1000.').last()),
    ).toBeVisible();
    expect((await gamma.kept()).history).toEqual([]);
  });
  await test.step('She sets 15, 30 and 60 XP and saves', async () => {
    await small.fill('15');
    await medium.fill('30');
    await large.fill('60');
    await saved(page);
    await small.scrollIntoViewIfNeeded();
    await sizes(['15', '30', '60']);
    await expect(xp.getByText('Enter a whole number from 1 to 1000.')).toHaveCount(0);
  });
  await test.step('After a reload: 15 XP for a small task and 30 for a medium one', async () => {
    await reloaded(page);
    await small.scrollIntoViewIfNeeded();
    await sizes(['15', '30', '60']);
    expect((await gamma.kept()).settings).toMatchObject({ xpSmall: 15, xpMedium: 30, xpLarge: 60 });
  });
  await test.step('And 60 for a large one', async () => {
    await large.scrollIntoViewIfNeeded();
    await expect(closeUp(large)).toHaveValue('60');
    await expectNoAccessibilityViolations(page);
  });
});

test('AC4: each change is listed in a history with who made it and when', async ({ page }) => {
  const gamma = await gammaWith(page);
  const entries = history(page).getByRole('listitem');
  const renamed = entries.filter({ hasText: 'changed the chapter’s name' });
  /** When the server says a change was made, as the page says it to this browser's member. */
  const whenOf = async (at: string) => {
    const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
    return `${dayOf(new Date(at), zone)}, ${timeOfDay(new Date(at), zone)}`;
  };

  await test.step('Before any change the history says that it is empty', async () => {
    await openSettings(page, gamma.slug);
    const empty = page.getByText(/^No setting has been changed yet\./);
    await empty.scrollIntoViewIfNeeded();
    await expect(closeUp(empty)).toBeVisible();
    await expect(history(page)).toHaveCount(0);
  });
  await test.step('Greta renames the chapter and saves: the change is listed under her name', async () => {
    await page.getByLabel('Chapter name').fill('Gamma Aarhus');
    await saved(page);
    await renamed.scrollIntoViewIfNeeded();
    await expect(closeUp(renamed)).toContainText(
      'Greta Example changed the chapter’s name from “Gamma” to “Gamma Aarhus”.',
    );
    // With it went her device's time zone, which no lead had saved: it is listed too.
    await expect(entries).toHaveText([/^Greta Example set the time zone to/, /the chapter’s name/]);
  });
  await test.step('With the day and the time the server made it', async () => {
    // The history holds settings' changes and, since stories 3.6 and 12.8, moderation and membership events.
    const made = (await gamma.kept()).history
      .flatMap((entry) => ('setting' in entry ? [entry] : []))
      .find(({ setting }) => setting === 'name');
    expect(made?.by).toBe('Greta Example');
    const when = await whenOf(made?.at ?? '');
    expect(when).toMatch(/^\w{3} \d{1,2} \w{3}, \d\d:\d\d$/);
    // Within the last minute by this machine's clock, which is the server's here.
    expect(Date.now() - Date.parse(made?.at ?? '')).toBeLessThan(60_000);
    await expect(closeUp(renamed.getByRole('time'))).toHaveText(when);
    await caption(page, `With the day and the time the server made it: ${when}`);
  });
  await test.step('Nora, a second lead, sets a large task to 60 XP and the leaderboard to off', async () => {
    const noraEmail = `nora.${gamma.slug}@nucleate.test`;
    await gamma.send(
      'POST',
      `/api/c/${gamma.slug}/invitations`,
      { people: [{ email: noraEmail, role: 'lead' }] },
      201,
    );
    const gretaCookies = await page.context().cookies();
    await page.context().clearCookies();
    const outbox = await page.request.get(`/api/demo/outbox?to=${noraEmail}`, {
      headers: bearer(SEED_TOKEN),
    });
    const token = outboxSchema.parse(await outbox.json())[0]?.link.split('#')[1];
    await gamma.send('POST', '/api/invitation', { token });
    await gamma.send('PUT', `/api/c/${gamma.slug}/me`, { ...noProfile, name: names.nora });
    await openSettings(page, gamma.slug);
    await page.getByLabel('Large task').fill('60');
    await page.getByLabel('Leaderboard').selectOption({ label: 'Off' });
    await saved(page);
    await entries.first().scrollIntoViewIfNeeded();
    // One entry for each setting, newest first, above the invitation and Greta's earlier changes.
    await expect(closeUp(entries.first())).toContainText(
      'Nora Example changed the XP for a large task from 50 to 60.',
    );
    await expect(entries.nth(1)).toContainText(
      'Nora Example changed the leaderboard from “Everyone, with an opt-out” to “Off”.',
    );
    await expect(entries).toHaveCount(5);
    await page.context().clearCookies();
    await page.context().addCookies(gretaCookies);
  });
  await test.step('Greta opens the history: both leads’ changes, each under its name', async () => {
    await openSettings(page, gamma.slug);
    await entries.last().scrollIntoViewIfNeeded();
    await expect(closeUp(entries.nth(1))).toContainText('Nora Example changed the leaderboard');
    await expect(closeUp(entries.nth(3))).toContainText('Greta Example set the time zone');
    await expect(renamed).toContainText('Greta Example changed the chapter’s name');
    await expect(entries.getByRole('time')).toHaveCount(5);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Saving what is already so lists nothing', async () => {
    await page.getByLabel('Large task').fill('60');
    await save(page).click();
    await expect(page.getByText('Nothing has changed.')).toBeVisible();
    await entries.first().scrollIntoViewIfNeeded();
    await expect(closeUp(entries.first())).toContainText('Nora Example changed the XP');
    await expect(entries).toHaveCount(5);
  });
  await test.step('Greta removes Nora from Gamma: her changes stay under her name', async () => {
    const nora = await gamma.idOf('nora');
    await gamma.send('PATCH', `/api/c/${gamma.slug}/people/${nora}`, { status: 'removed' });
    await reloaded(page);
    const noraXp = entries.filter({ hasText: 'Nora Example changed the XP for a large task' });
    await noraXp.scrollIntoViewIfNeeded();
    await expect(closeUp(noraXp)).toContainText(
      'Nora Example changed the XP for a large task from 50 to 60.',
    );
    await expect(entries.first()).toContainText('Greta Example removed Nora Example');
    await expect(entries).toHaveCount(6);
  });
});

test('A second lead’s change, made while the first lead’s page is open, is kept and shown, and the page says only what is so', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'lead' });
  const leaderboard = page.getByLabel('Leaderboard');
  const entries = history(page).getByRole('listitem');
  /** Nora, on a device of her own, while Greta's page stays as it is. */
  const noraSets = async (change: SettingsChange) => {
    await gamma.signInAs('nora');
    await gamma.change(change);
    await gamma.signInAs('greta');
  };
  await openSettings(page, gamma.slug);

  await test.step('Greta renames the chapter on a page that is behind: Nora’s changes stay as Nora made them', async () => {
    await noraSets({ leaderboard: 'off', xpLarge: 70 });
    await expect(chosenIn(leaderboard)).toHaveText('Everyone, with an opt-out');
    await page.getByLabel('Chapter name').fill('Gamma Aarhus');
    await saved(page);
    // Only the name was sent: the server has all three, and so has her page from its answer.
    expect((await gamma.kept()).settings).toMatchObject({
      name: 'Gamma Aarhus',
      leaderboard: 'off',
      xpLarge: 70,
    });
    await expect(chosenIn(leaderboard)).toHaveText('Off');
    await expect(page.getByLabel('Large task')).toHaveValue('70');
    await expect(entries).toHaveText([
      // Her device's time zone, which no lead had saved, went with the name.
      /^Greta Example set the time zone/,
      /^Greta Example changed the chapter’s name/,
      /^Nora Example changed the XP for a large task from 50 to 70\./,
      /^Nora Example changed the leaderboard/,
      /^Greta Example invited one person as a lead\./,
    ]);
  });
  await test.step('She presses Save with nothing changed: the page asks anew before it says so', async () => {
    await noraSets({ weekStart: 'sunday' });
    await page.getByText('Settings saved.').waitFor({ state: 'hidden' });
    await save(page).click();
    await expect(page.getByText('Nothing has changed.')).toBeVisible();
    await expect(chosenIn(page.getByLabel('Week starts on'))).toHaveText('Sunday');
    await expect(entries).toHaveCount(6);
  });
  await test.step('She chooses what Nora chose a moment ago: nothing is said to be saved', async () => {
    await noraSets({ accent: 'blue' });
    await accent(page, 'Blue').check();
    await save(page).click();
    await expect(entries).toHaveCount(7);
    // One toast for one save: the words are of what the server did, which was nothing.
    await expect(page.getByText('Nothing has changed.')).toBeVisible();
    await expect(page.getByText('Settings saved.')).toHaveCount(0);
    await expect(entries.first()).toContainText('Nora Example changed the accent');
    await expect(accent(page, 'Blue')).toBeChecked();
  });
});

test.describe('On a device set to Copenhagen’s clock', () => {
  test.use({ timezoneId: 'Europe/Copenhagen' });

  test('A chapter with no time zone saved offers the lead’s own, marked as not saved; one Save keeps it', async ({
    page,
  }) => {
    const gamma = await gammaWith(page);
    const zone = page.getByLabel('Time zone');
    const notSaved = page.getByText('Not saved yet: this is your device’s time zone.');
    await openSettings(page, gamma.slug);

    await test.step('The chapter is on UTC; the page offers Copenhagen, and says it is not saved yet', async () => {
      expect(await gamma.kept()).toMatchObject({
        settings: { timeZone: 'UTC' },
        timeZoneSaved: false,
      });
      await expect(chosenIn(closeUp(zone))).toHaveText(/^Copenhagen \(GMT\+[12]\)$/);
      await expect(closeUp(notSaved)).toBeVisible();
    });
    await test.step('The menu begins with her device’s zone and UTC, then every place from A', async () => {
      await expect(zone.getByRole('option').nth(0)).toHaveText(/^Copenhagen/);
      await expect(zone.getByRole('option').nth(1)).toHaveText(/^UTC/);
      await expect(zone.getByRole('option').nth(2)).toHaveText(/^Abidjan/);
      // Each place once.
      await expect(zone.locator('option[value="Europe/Copenhagen"]')).toHaveCount(1);
      await caption(
        page,
        'The menu begins with her device’s zone and UTC, then every place from A',
      );
    });
    await test.step('She saves: Copenhagen is the chapter’s time zone, and the history lists it', async () => {
      await saved(page);
      await zone.scrollIntoViewIfNeeded();
      await expect(notSaved).toHaveCount(0);
      await expect(
        closeUp(page.getByText('The chapter’s week starts and ends by its clock.')),
      ).toBeVisible();
      expect(await gamma.kept()).toMatchObject({
        settings: { timeZone: 'Europe/Copenhagen' },
        timeZoneSaved: true,
      });
      await expect(history(page).getByRole('listitem')).toHaveText([
        /^Greta Example changed the time zone from “UTC \(GMT\+0\)” to “Copenhagen \(GMT\+[12]\)”\./,
      ]);
    });
    await test.step('Saved, it is offered as kept, to whoever opens the page, wherever', async () => {
      await reloaded(page);
      await expect(chosenIn(closeUp(zone))).toHaveText(/^Copenhagen/);
      await expect(notSaved).toHaveCount(0);
    });
  });

  test('A lead who means UTC chooses it and saves: it is listed once, and the device’s zone is offered no more', async ({
    page,
  }) => {
    const gamma = await gammaWith(page);
    const zone = page.getByLabel('Time zone');
    await openSettings(page, gamma.slug);
    const devices = page.getByText('Not saved yet: this is your device’s time zone.');
    await expect(devices).toBeVisible();
    await zone.selectOption('UTC');
    // What she chose is not her device's: the line under the menu no longer says it is, and the
    // line above Save still says that the time zone is not saved.
    await expect(devices).toHaveCount(0);
    await expect(page.getByRole('form').getByRole('status')).toHaveText(
      'Not saved yet: the time zone.',
    );
    await zone.selectOption('Europe/Copenhagen');
    await expect(devices).toBeVisible();
    await zone.selectOption('UTC');
    await saved(page);
    await expect(history(page).getByRole('listitem')).toHaveText([
      /^Greta Example set the time zone to “UTC \(GMT\+0\)”\./,
    ]);
    await reloaded(page);
    await expect(chosenIn(zone)).toHaveText(/^UTC/);
    await expect(page.getByText('Not saved yet: this is your device’s time zone.')).toHaveCount(0);
    // Nothing differs now: a second Save says so, and lists nothing.
    await save(page).click();
    await expect(page.getByText('Nothing has changed.')).toBeVisible();
    await expect(history(page).getByRole('listitem')).toHaveCount(1);
  });
});

test('Every accent of the palette keeps a member’s letters readable, and the choice has a name beside its colour', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const rgb = (colour: string) => (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  for (const one of accents) {
    await gamma.change({ accent: one });
    await openSettings(page, gamma.slug);
    const letters = more(page).getByText('GE');
    const drawn = await letters.evaluate((disc) => {
      const { color, backgroundColor } = getComputedStyle(disc);
      // The accent as text on a card, as a highlighted figure is set.
      const probe = document.createElement('i');
      probe.style.color = 'var(--color-accent-ink)';
      probe.style.backgroundColor = 'var(--color-surface)';
      disc.append(probe);
      const onCard = getComputedStyle(probe);
      const colours = { color, backgroundColor, ink: onCard.color, card: onCard.backgroundColor };
      probe.remove();
      return colours;
    });
    expect(
      contrast(rgb(drawn.color), rgb(drawn.backgroundColor)),
      `${one}: the letters on their tint`,
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrast(rgb(drawn.ink), rgb(drawn.card)),
      `${one}: as text on a card`,
    ).toBeGreaterThanOrEqual(4.5);
    await expect(page.locator('[data-accent]').first()).toHaveAttribute('data-accent', one);
  }
  // Colour never carries the choice alone: each has its name, and the chosen one says so.
  await expect(page.getByRole('radiogroup', { name: 'Accent' }).getByRole('radio')).toHaveCount(4);
  for (const label of ['Green', 'Blue', 'Purple', 'Yellow']) {
    await expect(page.getByRole('radiogroup', { name: 'Accent' }).getByText(label)).toBeVisible();
  }
  await expect(accent(page, 'Yellow')).toBeChecked();
  await expectNoAccessibilityViolations(page);
});

test('The chosen accent has a mark of its own, which a forced-colours theme keeps when it takes the fills away', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await openSettings(page, gamma.slug);
  const swatches = page.getByRole('radiogroup', { name: 'Accent' });
  const marks = swatches.locator('svg');
  const rgb = (colour: string) => (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
  for (const theme of ['none', 'active'] as const) {
    await page.emulateMedia({ forcedColors: theme });
    for (const chosen of ['Green', 'Purple']) {
      await accent(page, chosen).check();
      // One mark, in the chosen pill, and none in the others.
      await expect(marks.filter({ visible: true })).toHaveCount(1);
      const pill = swatches.locator('label', { has: page.getByRole('radio', { checked: true }) });
      await expect(pill).toHaveText(chosen);
      const mark = pill.locator('svg');
      await expect(mark).toBeVisible();
      // The mark is drawn in a colour that can be told from the disc it lies on, in either theme:
      // black on the accent's colour, and the theme's own text colour where the fills are taken away.
      const drawn = await mark.evaluate((svg) => ({
        ink: getComputedStyle(svg).color,
        disc: getComputedStyle(svg.parentElement ?? svg).backgroundColor,
      }));
      expect(
        contrast(rgb(drawn.ink), rgb(drawn.disc)),
        `${chosen}, forced colours ${theme}`,
      ).toBeGreaterThanOrEqual(3);
    }
  }
});

test('A reader whose own time zone this browser does not know still reads the history, by the device’s clock', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await gamma.change({ accent: 'blue' });
  const [made] = (await gamma.kept()).history;
  // As a server with a newer list of zones than this browser's would answer who she is.
  await page.route(`**/api/c/${gamma.slug}/me`, async (route) => {
    const answered = await route.fetch();
    const me = (await answered.json()) as { member: object };
    await route.fulfill({
      response: answered,
      json: { ...me, member: { ...me.member, timeZone: 'Mars/Olympus_Mons' } },
    });
  });
  await openSettings(page, gamma.slug);
  const device = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const at = new Date(made?.at ?? '');
  await expect(history(page).getByRole('listitem').getByRole('time')).toHaveText(
    `${dayOf(at, device)}, ${timeOfDay(at, device)}`,
  );
});

test('On the smallest phone a lead’s More sheet shows every way whole, Settings and Sign out among them', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(`/${gamma.slug}/home`);
  await more(page).click();
  const ways = sheet(page).locator('a, button');
  // Three places, People and Teams, her profile, Partners, Invitations, onboarding, Chapter health and Settings, Close and Sign out.
  await expect(ways).toHaveCount(13);
  await expect(sheet(page).getByRole('link', { name: 'Partners' })).toHaveAttribute(
    'href',
    `/${gamma.slug}/partners`,
  );
  await expect(sheet(page).getByRole('link', { name: 'Manage onboarding' })).toHaveAttribute(
    'href',
    `/${gamma.slug}/onboarding`,
  );
  await expect(sheet(page).getByRole('link', { name: 'Chapter health' })).toHaveAttribute(
    'href',
    `/${gamma.slug}/health`,
  );
  for (const way of await ways.all()) {
    const name = (await way.getAttribute('aria-label')) ?? (await way.innerText());
    // Whole in the window, with nothing of it under the window's edge, and a target of 44 pixels.
    await expect(way, name).toBeInViewport({ ratio: 1 });
    expect((await way.boundingBox())?.height, `the height of ${name}`).toBeGreaterThanOrEqual(44);
  }
  // Nothing is left to scroll to: the sheet is as tall as what it holds.
  expect(await sheet(page).evaluate((dialog) => dialog.scrollHeight - dialog.clientHeight)).toBe(0);
  expect(await misfits(page)).toEqual([]);
  await expectNoAccessibilityViolations(page);
});

test('The accent’s pills are radio buttons: Tab reaches the chosen one, the arrow keys move among them, each with a ring', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  await openSettings(page, gamma.slug);
  await page.getByLabel('Week starts on').focus();
  await page.keyboard.press('Tab');
  await expect(accent(page, 'Green')).toBeFocused();
  for (const next of ['Blue', 'Purple', 'Yellow']) {
    await page.keyboard.press('ArrowRight');
    await expect(accent(page, next)).toBeFocused();
    await expect(accent(page, next)).toBeChecked();
    // The ring of the design guide, around the pill itself, which is the size of a target.
    await expect
      .poll(async () => (await focusRingOf(accent(page, next))).line, `the ring on ${next}`)
      .toBe('2px solid');
    const box = await accent(page, next).boundingBox();
    expect(box?.height, `the height of ${next}`).toBe(44);
    expect(box?.width, `the width of ${next}`).toBeGreaterThanOrEqual(44);
  }
  // One stop for Tab: the next is the control after the group.
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Leaderboard')).toBeFocused();
});

test('The components page shows the choice under its label and the colour pills, to try', async ({
  page,
}) => {
  await page.goto('/components');
  const inputs = page.getByRole('region', { name: 'Inputs' });
  // A select under its label, with its line of help.
  const choice = inputs.getByLabel('Time zone');
  await expect(choice).toBeVisible();
  await choice.selectOption({ label: 'Copenhagen (GMT+1)' });
  await expect(inputs.getByText('Dates and times are shown in it.')).toBeVisible();
  // The colour pills, which answer a press and the arrow keys.
  const pills = inputs.getByRole('radiogroup', { name: 'Accent' });
  await expect(pills.getByRole('radio')).toHaveCount(4);
  await pills.getByRole('radio', { name: 'Purple' }).check();
  await expect(pills.getByRole('radio', { name: 'Purple' })).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(pills.getByRole('radio', { name: 'Yellow' })).toBeChecked();
  await expect(pills.locator('svg').filter({ visible: true })).toHaveCount(1);
  await expectNoAccessibilityViolations(page);
});

test('A save that fails or gets no answer says so and keeps what was typed; two presses save once', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const settings = `**/api/c/${gamma.slug}/settings`;
  const name = page.getByLabel('Chapter name');
  // A time zone is saved, so that each save below is of what its step names and nothing else.
  await gamma.change({ timeZone: 'Europe/Copenhagen' });
  await openSettings(page, gamma.slug);

  await test.step('The server refuses: “Not saved. Try again.”, and the name she typed stays', async () => {
    await page.route(settings, (route) =>
      route.request().method() === 'PATCH' ? route.fulfill({ status: 500 }) : route.fallback(),
    );
    await name.fill('Gamma Odense');
    await save(page).click();
    await expect(page.getByText('Not saved. Try again.')).toBeVisible();
    await expect(name).toHaveValue('Gamma Odense');
    await expect(save(page)).toBeFocused();
    await page.unroute(settings);
  });
  await test.step('No answer comes, though the server saved: the history is asked for and shows it', async () => {
    await page.route(settings, async (route) => {
      if (route.request().method() !== 'PATCH') return route.fallback();
      await route.fetch();
      return route.abort();
    });
    await save(page).click();
    await expect(page.getByText('No answer. Check the history.')).toBeVisible();
    await expect(history(page).getByRole('listitem')).toHaveCount(2);
    await expect(name).toHaveValue('Gamma Odense');
    await page.unroute(settings);
    // What she typed is what is kept now: saving again has nothing to save.
    await save(page).click();
    await expect(page.getByText('Nothing has changed.')).toBeVisible();
  });
  await test.step('A late answer never takes the place of a newer one', async () => {
    // A save gets no answer, and the settings asked for after it are held back on their way.
    const late: (() => Promise<void>)[] = [];
    let lost = false;
    await page.route(settings, async (route) => {
      const saving = route.request().method() === 'PATCH';
      if ((saving && lost) || (!saving && late.length > 0)) return route.fallback();
      const answered = await route.fetch();
      if (!saving) return void late.push(() => route.fulfill({ response: answered }));
      lost = true;
      return route.abort();
    });
    await name.fill('Gamma Vejle');
    await save(page).click();
    await expect(page.getByText('No answer. Check the history.')).toBeVisible();
    await expect.poll(() => late.length).toBe(1);
    // Meanwhile she saves again, and is answered: four changes are listed.
    await page.getByLabel('Small task').fill('12');
    await saved(page);
    await expect(history(page).getByRole('listitem')).toHaveCount(4);
    // The held answer arrives last. It knows of three changes, and is not taken.
    await late[0]?.();
    await expect(page.getByLabel('Chapter name')).toHaveValue('Gamma Vejle');
    await page.getByLabel('Chapter name').fill('Gamma Vejle ');
    await save(page).click();
    await expect(page.getByText('Nothing has changed.')).toBeVisible();
    await expect(history(page).getByRole('listitem')).toHaveCount(4);
    await expect(page.getByLabel('Small task')).toHaveValue('12');
    await page.unroute(settings);
  });
  await test.step('A double click saves once', async () => {
    let patches = 0;
    await page.route(settings, (route) => {
      if (route.request().method() === 'PATCH') patches += 1;
      return route.fallback();
    });
    // What the form itself is asked: the second click of the gesture does not reach it.
    await page.evaluate(() => {
      const count = () => {
        document.body.dataset.asked = String(Number(document.body.dataset.asked ?? 0) + 1);
      };
      addEventListener('submit', count, true);
    });
    await name.fill('Gamma Aalborg');
    await save(page).dblclick();
    await expect(page.getByText('Settings saved.')).toBeVisible();
    expect(patches).toBe(1);
    await expect(history(page).getByRole('listitem')).toHaveCount(5);
    await expect(page.locator('body')).toHaveAttribute('data-asked', '1');
    // A person's double click takes longer than an answer may: the second click of a gesture whose
    // first was answered already reaches the form no more than one made while it waited.
    const button = await save(page).boundingBox();
    const middle = [(button?.x ?? 0) + (button?.width ?? 0) / 2, (button?.y ?? 0) + 20] as const;
    await page.mouse.move(...middle);
    await page.mouse.down({ clickCount: 2 });
    await page.mouse.up({ clickCount: 2 });
    await expect(page.locator('body')).toHaveAttribute('data-asked', '1');
    await page.mouse.click(...middle);
    await expect(page.locator('body')).toHaveAttribute('data-asked', '2');
    // That press of its own asks the server what it keeps, and waits for its answer.
    await expect(page.getByText('Nothing has changed.')).toBeVisible();
  });
  await test.step('The server holds the order of the XP too: a change that breaks it is refused, and the page says so', async () => {
    // As a page that is behind would ask: 51 for a medium task, where a large one earns 50.
    await gamma.send('PATCH', `/api/c/${gamma.slug}/settings`, { xpMedium: 51 }, 409);
    await page.route(settings, (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({ status: 409, json: { refused: 'xpOrder' } })
        : route.fallback(),
    );
    const medium = page.getByLabel('Medium task');
    await medium.fill('26');
    await save(page).click();
    await expect(page.getByText('Not saved. Check the XP.')).toBeVisible();
    await expect(medium).toHaveValue('26');
    await page.unroute(settings);
    await medium.fill('25');
  });
  await test.step('She is made a member meanwhile: the server’s refusal is the page for leads', async () => {
    await page.route(settings, (route) =>
      route.request().method() === 'PATCH' ? route.fulfill({ status: 403 }) : route.fallback(),
    );
    await name.fill('Gamma Esbjerg');
    await save(page).click();
    await expect(title(page, 'This page is for leads')).toBeVisible();
    // The form and its button are gone: the keyboard is on the screen, not on nothing.
    await expect(page.locator('main')).toBeFocused();
  });
});

test('The settings could not be loaded: the page says so, and Try again loads them', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  const settings = `**/api/c/${gamma.slug}/settings`;
  await page.route(settings, (route) => route.fulfill({ status: 500 }));
  await page.goto(`/${gamma.slug}/settings`);
  await expect(page.getByText('The settings could not be loaded.')).toBeVisible();
  await expect(title(page, 'Settings')).toBeVisible();
  await expectNoAccessibilityViolations(page);

  await page.unroute(settings);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByLabel('Chapter name')).toHaveValue('Gamma');
  await expect(page.locator('main')).toBeFocused();
});

for (const width of [320, phone.viewport.width, 1280]) {
  test(`While the settings are asked for, grey bars stand where the form will, at ${width} pixels wide: nothing moves when it comes`, async ({
    page,
  }) => {
    const gamma = await gammaWith(page);
    const held: (() => Promise<void>)[] = [];
    await page.route(`**/api/c/${gamma.slug}/settings`, (route) => {
      held.push(() => route.continue());
    });
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/${gamma.slug}/settings`);
    const heading = page.getByRole('heading', { name: 'History' });
    await expect(heading).toBeVisible();
    // The local app asks twice as a screen opens, as React has it while an app is developed.
    await expect.poll(() => held.length).toBeGreaterThan(0);
    const before = await heading.boundingBox();
    /** Where each thing found stands in the page, to the half pixel. */
    const placed = (found: Locator) =>
      found.evaluateAll((all) =>
        all.map((one) => {
          const { x, y, width: wide, height } = one.getBoundingClientRect();
          return [x, y + scrollY, wide, height].map((part) => Math.round(part * 2) / 2).join(' ');
        }),
      );
    // What is drawn in the quiet grey while the card waits: a bar or a block for each part.
    const grey = await placed(
      page.locator('main [aria-busy="true"] [aria-hidden="true"] *').filter({
        has: page.locator('xpath=self::*[contains(concat(" ", @class, " "), " bg-line ")]'),
      }),
    );
    // Nothing of the form is there to be read, typed in or reached by the keyboard.
    await expect(page.getByRole('form')).toHaveCount(0);
    await expect(page.getByRole('textbox')).toHaveCount(0);
    await title(page, 'Settings').focus();
    await page.keyboard.press('Tab');
    expect(await page.evaluate(() => document.activeElement?.closest('main'))).toBeNull();
    await expectNoAccessibilityViolations(page);

    for (const answer of held) await answer();
    await expect(page.getByLabel('Chapter name')).toBeVisible();
    // The history has not moved, and each control stands exactly where a grey block of its shape stood.
    expect(await heading.boundingBox()).toEqual(before);
    const controls = await placed(
      page.getByRole('form').locator('input, select, button[type="submit"]'),
    );
    await expect(page.getByRole('combobox', { name: 'Event budget currency' })).toHaveValue('DKK');
    await expect(page.getByRole('textbox', { name: 'Second approval above (DKK)' })).toHaveValue(
      '',
    );
    // The chapter name, four menus, four pills, the budget limit, three sizes and Save.
    expect(controls).toHaveLength(14);
    expect(grey).toEqual(expect.arrayContaining(controls));
  });
}

for (const width of [320, phone.viewport.width, 1440]) {
  test(`At ${width} pixels wide the longest names and a long history fit the settings page`, async ({
    page,
  }) => {
    const longest = 'Gammelby-Vesterhavsk '.repeat(3).slice(0, 60);
    expect(longest).toHaveLength(60);
    const gamma = await gammaWith(page, {}, longest);
    await gamma.send('PUT', `/api/c/${gamma.slug}/me`, {
      ...noProfile,
      name: 'Maximiliane-Alexandrine Exampleberger-Sampleholm von Example',
    });
    // Forty changes, the name among them, from one sixty letters to another.
    for (let at = 0; at < 20; at += 1) {
      await gamma.change({ xpLarge: 100 + at, name: `${longest.slice(0, 58)}${10 + at}` });
    }
    await page.setViewportSize({ width, height: 900 });
    await openSettings(page, gamma.slug);
    // The newest twenty, and the rest behind one press.
    await expect(history(page).getByRole('listitem')).toHaveCount(20);
    expect(await misfits(page)).toEqual([]);
    await page.getByRole('button', { name: 'Show older changes' }).click();
    await expect(history(page).getByRole('listitem')).toHaveCount(40);
    await history(page).getByRole('listitem').last().scrollIntoViewIfNeeded();
    expect(await misfits(page)).toEqual([]);
    await expectNoAccessibilityViolations(page);
  });
}

test('The history shows the newest twenty changes; “Show older changes” shows twenty more, with the keyboard on the first of them', async ({
  page,
}) => {
  const gamma = await gammaWith(page);
  // A hundred and one changes: one more than the server answers.
  for (let at = 0; at <= 100; at += 1) await gamma.change({ xpLarge: 100 + at });
  await openSettings(page, gamma.slug);
  const entries = history(page).getByRole('listitem');
  const older = page.getByRole('button', { name: 'Show older changes' });
  const kept = page.getByText(
    'These are the 100 newest changes. Older ones are kept, and cannot be read here yet.',
  );

  await expect(entries).toHaveCount(20);
  await expect(entries.first()).toContainText('from 199 to 200.');
  await expect(kept).toHaveCount(0);
  for (const shown of [40, 60, 80, 100]) {
    await older.focus();
    await page.keyboard.press('Enter');
    await expect(entries).toHaveCount(shown);
    // The keyboard is on the first change that was not there before, and the page has it in view.
    await expect(entries.nth(shown - 20)).toBeFocused();
    await expect(entries.nth(shown - 20)).toBeInViewport();
  }
  // All that the server answered is shown: nothing more to show, and what cannot be is said.
  await expect(older).toHaveCount(0);
  await expect(kept).toBeVisible();
  await expect(entries.last()).toContainText('from 100 to 101.');
  await expectNoAccessibilityViolations(page);

  // A change made now is listed at the top, and what was shown stays shown.
  await page.getByLabel('Small task').fill('11');
  await saved(page);
  await expect(entries.first()).toContainText('the XP for a small task from 10 to 11.');
  await expect(entries).toHaveCount(100);
});
