import { randomUUID } from 'node:crypto';
import { dateIn, dayOf } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, closeUp } from './support/evidence';
import { stopClock, title } from './support/focus';
import { gammaWith, names } from './support/gamma';
import { holdAnswers } from './support/keyboard';
import { linesOf, misfits } from './support/measure';

// Story 8.5, "Offer perks": a lead lists a perk with what it is and how to qualify, by role or by
// XP in the season that runs; a member sees which they qualify for and asks for one, and a lead
// confirms it. Each test makes a Gamma of its own. Its people earn XP by a lead's correction, the
// quickest XP to give through the API, in a season started without the page. Gamma is put on a
// zone of a whole hour where it is about noon now, so that no midnight falls inside a test, and
// the day a request was made is said by the product's one date helper, as the page says it.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const narrowest = { width: 320, height: 568 };
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

/** A zone of a whole hour from UTC where it is noon or just after now. */
function noonZone() {
  const ahead = 12 - new Date().getUTCHours();
  return ahead === 0 ? 'Etc/GMT' : `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}`;
}

/** Gamma with Carl, a coordinator, and Nora, a member, on a zone where it is about noon. The page is Greta's. */
async function gammaOf(page: Page) {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const zone = noonZone();
  await gamma.send('PATCH', `${gamma.at}/settings`, { timeZone: zone });
  return { gamma, zone, today: dateIn(new Date(), zone), said: () => dayOf(new Date(), zone) };
}

/** Who is signed in, by their id in Gamma. */
async function idOf(gamma: Gamma, who: 'carl' | 'nora') {
  await gamma.signInAs(who);
  const me = (await (await gamma.send('GET', `${gamma.at}/me`)).json()) as {
    member: { id: string };
  };
  return me.member.id;
}

/** A perk Greta lists without the page, as her page would. */
async function listed(gamma: Gamma, name: string, rule: object) {
  await gamma.signInAs('greta');
  await gamma.send('POST', `${gamma.at}/perks`, {
    id: randomUUID(),
    name,
    what: `${name}, for good work.`,
    rule,
  });
}

/**
 * AC2's start, made without the page: a season that runs, in which Greta gave Nora 60 XP, and
 * three perks: Summit ticket for coordinators, Lab tour from 50 XP this season and Mentor lunch
 * from 200. Some twenty requests, none of them the criterion: a fixture with time of its own
 * (`docs/TEST_STRATEGY.md`, section 2). The page is Nora's.
 */
async function threePerks(page: Page) {
  const { gamma, today, said } = await gammaOf(page);
  const nora = await idOf(gamma, 'nora');
  await gamma.signInAs('greta');
  await gamma.send('POST', `${gamma.at}/rank/seasons`, {
    id: randomUUID(),
    name: 'Spring push',
    first: today,
    last: today,
  });
  await gamma.send('PUT', `${gamma.at}/people/${nora}/xp-corrections/${randomUUID()}`, {
    xp: 60,
    reason: 'Ran the stand at the fair',
  });
  await listed(gamma, 'Summit ticket', { by: 'role', role: 'coordinator' });
  await listed(gamma, 'Lab tour', { by: 'xp', xp: 50 });
  await listed(gamma, 'Mentor lunch', { by: 'xp', xp: 200 });
  await gamma.signInAs('nora');
  return { gamma, said };
}

// Gamma is made before a test's first step, in a time of its own: it is no criterion.
const test = base.extend<{
  chapter: Awaited<ReturnType<typeof gammaOf>>;
  perks: Awaited<ReturnType<typeof threePerks>>;
}>({
  chapter: [async ({ page }, use) => use(await gammaOf(page)), { timeout: 60_000 }],
  perks: [async ({ page }, use) => use(await threePerks(page)), { timeout: 60_000 }],
});

async function openPerks(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/perks`);
  await expect(title(page, 'Perks')).toBeVisible();
}

const button = (page: Page | Locator, name: string) =>
  page.getByRole('button', { name, exact: true });
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
/** One perk on the Perks page, by its name. */
const perk = (page: Page, name: string) =>
  page
    .getByRole('list', { name: 'Perks', exact: true })
    .getByRole('listitem')
    .filter({ has: page.getByRole('heading', { name, exact: true }) });
/** One request in a lead's list, by who asked. */
const request = (page: Page, who: string) =>
  page
    .getByRole('list', { name: 'Asked for', exact: true })
    .getByRole('listitem')
    .filter({ hasText: who });

/** Greta lists a perk on her page: its name, what it is and how to qualify. */
async function listOnThePage(page: Page, name: string, what: string, how: () => Promise<void>) {
  await button(page, 'List a perk').click();
  await expect(title(page, 'List a perk')).toBeFocused();
  await field(page, 'Name').fill(name);
  await field(page, 'What it is').fill(what);
  await how();
}

test('AC1: as a lead, I can list a perk with what it is and how to qualify, by role or by season XP @phone', async ({
  page,
  chapter: { gamma },
}) => {
  await test.step('Rank leads to the chapter’s perks', async () => {
    await page.goto(`/${gamma.slug}/rank`);
    await page.getByRole('link', { name: 'See the chapter’s perks' }).click();
    await expect(closeUp(title(page, 'Perks'))).toBeFocused();
  });
  await test.step('No perks yet: Greta, a lead, can list one', async () => {
    await expect(closeUp(page.getByText('No perks yet.', { exact: true }))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She names a perk and says what it is', async () => {
    await listOnThePage(page, 'Summit ticket', 'A free ticket to the autumn summit.', async () => {
      await expect(closeUp(field(page, 'What it is'))).toHaveValue(
        'A free ticket to the autumn summit.',
      );
    });
  });
  await test.step('It is for coordinators: by role', async () => {
    await page.getByRole('radio', { name: 'By role' }).check();
    await page.getByRole('radio', { name: 'Coordinators' }).check();
    await expect(closeUp(page.getByRole('radiogroup', { name: 'Role' }))).toContainText(
      'Coordinators',
    );
    await expect(page.getByRole('radio', { name: 'Coordinators' })).toBeChecked();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She lists it: “Perk listed.”', async () => {
    await stopClock(page);
    await button(page, 'List perk').click();
    await expect(closeUp(page.getByText('Perk listed.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();
  await test.step('Perks shows it, with what it is and who it is for', async () => {
    const summit = perk(page, 'Summit ticket');
    await expect(closeUp(summit)).toContainText('A free ticket to the autumn summit.');
    await expect(summit).toContainText('For coordinators');
  });
  await test.step('A second perk qualifies by season XP: 50 XP this season', async () => {
    await listOnThePage(page, 'Lab tour', 'A guided tour of a partner’s lab.', async () => {
      await page.getByRole('radio', { name: 'By season XP' }).check();
      await field(page, 'Season XP').fill('50');
      await expect(closeUp(field(page, 'Season XP'))).toHaveValue('50');
    });
  });
  await test.step('Listed, it says so: 50 XP this season', async () => {
    await button(page, 'List perk').click();
    await expect(closeUp(perk(page, 'Lab tour'))).toContainText('50 XP this season');
  });
  await test.step('Nora, a member, sees both perks, and nothing to list one with', async () => {
    await gamma.signInAs('nora');
    await openPerks(page, gamma);
    await expect(
      closeUp(page.getByRole('list', { name: 'Perks' }).getByRole('heading')),
    ).toHaveText(['Lab tour', 'Summit ticket']);
    await expect(button(page, 'List a perk')).toHaveCount(0);
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: I can see which perks I qualify for and ask for one, and a lead confirms @phone', async ({
  page,
  perks: { gamma, said },
}) => {
  await test.step('Nora qualifies for Lab tour, with 60 XP this season', async () => {
    await openPerks(page, gamma);
    await expect(closeUp(perk(page, 'Lab tour'))).toContainText('You qualify.');
  });
  await test.step('Not yet for Mentor lunch: she has 60 of its 200 XP', async () => {
    const lunch = perk(page, 'Mentor lunch');
    await expect(closeUp(lunch)).toContainText('You have 60 of 200 XP this season.');
    await expect(button(lunch, 'Ask for it')).toHaveCount(0);
  });
  await test.step('Nor for Summit ticket, which is for coordinators', async () => {
    const summit = perk(page, 'Summit ticket');
    await expect(closeUp(summit)).toContainText('For coordinators');
    await expect(summit).toContainText('Coordinators can ask for it.');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She asks for Lab tour: a lead will confirm', async () => {
    const tour = perk(page, 'Lab tour');
    await button(tour, 'Ask for it').click();
    const asked = tour.getByText(`You asked on ${said()}. A lead will confirm.`);
    await expect(closeUp(asked)).toBeFocused();
  });
  await test.step('Greta, a lead, finds Nora’s request', async () => {
    await gamma.signInAs('greta');
    await openPerks(page, gamma);
    const nora = request(page, names.nora);
    await nora.scrollIntoViewIfNeeded();
    await expect(closeUp(nora)).toContainText(`${names.nora} asked for Lab tour`);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She confirms: it is asked first, as it cannot be undone', async () => {
    await button(request(page, names.nora), 'Confirm').click();
    const sheet = page.getByRole('dialog');
    await expect(
      closeUp(sheet.getByRole('heading', { name: `Confirm Lab tour for ${names.nora}?` })),
    ).toBeVisible();
    await expect(button(sheet, 'Cancel')).toBeFocused();
  });
  await test.step('Confirmed: “Perk confirmed.”', async () => {
    await stopClock(page);
    await button(page.getByRole('dialog'), 'Confirm').click();
    await expect(closeUp(page.getByText('Perk confirmed.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();
  await test.step('The request says who confirmed it, and when; the keyboard is on it', async () => {
    const done = request(page, names.nora).getByText(`You confirmed it on ${said()}.`);
    await expect(closeUp(done)).toBeFocused();
  });
  await test.step('Nora reads that Greta confirmed her Lab tour', async () => {
    await gamma.signInAs('nora');
    await openPerks(page, gamma);
    await expect(closeUp(perk(page, 'Lab tour'))).toContainText(
      `${names.greta} confirmed it on ${said()}.`,
    );
  });
  await test.step('Carl, a coordinator, qualifies for Summit ticket', async () => {
    await gamma.signInAs('carl');
    await openPerks(page, gamma);
    const summit = perk(page, 'Summit ticket');
    await expect(closeUp(summit)).toContainText('You qualify.');
    await expect(button(summit, 'Ask for it')).toBeVisible();
  });
});

test('The perk’s page says what is missing under each field, an emptied XP field included @phone', async ({
  page,
  chapter: { gamma },
}) => {
  const thrown: string[] = [];
  page.on('pageerror', ({ message }) => thrown.push(message));
  await page.goto(`/${gamma.slug}/perks/new`);
  await expect(title(page, 'List a perk')).toBeVisible();
  await test.step('Nothing written: each field says what it needs, the keyboard on the name', async () => {
    await page.getByRole('radio', { name: 'By season XP' }).check();
    await field(page, 'Season XP').fill('40');
    await field(page, 'Season XP').fill('');
    await button(page, 'List perk').click();
    await expect(closeUp(page.getByText('Give the perk a name.'))).toBeVisible();
    await expect(page.getByText('Say what the perk is.')).toBeVisible();
    await expect(field(page, 'Name')).toBeFocused();
  });
  await test.step('The emptied XP says so too, and the page goes on', async () => {
    const said = page.getByText('Enter a whole number of XP from 1 to 10000.');
    await said.scrollIntoViewIfNeeded();
    await expect(closeUp(said)).toBeVisible();
    expect(thrown).toEqual([]);
  });
  await test.step('Written in full, it is listed', async () => {
    await field(page, 'Name').fill('Lab tour');
    await field(page, 'What it is').fill('A guided tour of a partner’s lab.');
    await field(page, 'Season XP').fill('50');
    await button(page, 'List perk').click();
    await expect(closeUp(perk(page, 'Lab tour'))).toContainText('50 XP this season');
  });
  await test.step('A member who comes to its address is told it is for leads', async () => {
    await gamma.signInAs('nora');
    await page.goto(`/${gamma.slug}/perks/new`);
    await expect(
      closeUp(page.getByRole('heading', { name: 'This page is for leads' })),
    ).toBeVisible();
  });
});

test('What a lead writes is kept through a reload, and Cancel lets it go @phone', async ({
  page,
  chapter: { gamma },
}) => {
  await page.goto(`/${gamma.slug}/perks/new`);
  await field(page, 'Name').fill('Lab tour');
  await page.getByRole('radio', { name: 'By role' }).check();
  await page.getByRole('radio', { name: 'Leads' }).check();
  await page.reload();
  await expect(field(page, 'Name')).toHaveValue('Lab tour');
  await expect(page.getByRole('radio', { name: 'Leads' })).toBeChecked();
  await button(page, 'Cancel').click();
  await expect(title(page, 'Perks')).toBeFocused();
  await page.goto(`/${gamma.slug}/perks/new`);
  await expect(field(page, 'Name')).toHaveValue('');
});

test('Without a season that runs, no perk by season XP can be asked for, and the server refuses it too', async ({
  page,
  chapter: { gamma },
}) => {
  await listed(gamma, 'Lab tour', { by: 'xp', xp: 1 });
  await gamma.signInAs('nora');
  await openPerks(page, gamma);
  const tour = perk(page, 'Lab tour');
  await expect(tour).toContainText('It opens when a season runs.');
  await expect(button(tour, 'Ask for it')).toHaveCount(0);
  const perks = (await (await gamma.send('GET', `${gamma.at}/perks`)).json()) as {
    perks: { id: string }[];
  };
  await gamma.send('PUT', `${gamma.at}/perks/${perks.perks[0]?.id ?? ''}/request`, {}, 409);
});

test('Long names wrap inside their card at 320 wide, and no rule or status breaks inside itself @phone', async ({
  page,
  perks: { gamma },
}) => {
  const long = 'Konstantinopoulou Leadership Retreat Weekend With Partners';
  await listed(gamma, long, { by: 'xp', xp: 9999 });
  await gamma.signInAs('nora');
  for (const size of [narrowest, phone, desktop]) {
    await page.setViewportSize(size);
    await openPerks(page, gamma);
    const card = perk(page, long);
    await expect(card).toBeVisible();
    expect(await misfits(page), `${size.width} wide`).toEqual([]);
    // The name wraps between its words, whole, inside the card.
    const name = await linesOf(card.getByRole('heading'));
    expect(name.join(' '), `${size.width} wide`).toBe(long);
    // The rule is one line, whatever the width.
    expect(
      await linesOf(card.getByText('9999 XP this season', { exact: true })),
      `${size.width} wide`,
    ).toHaveLength(1);
    expect(
      await linesOf(perk(page, 'Summit ticket').getByText('For coordinators', { exact: true })),
    ).toHaveLength(1);
  }
});

test('Perks opens without moving what stands above its list, at 320 and 1440 @phone', async ({
  page,
  perks: { gamma },
}) => {
  await gamma.signInAs('greta');
  for (const size of [narrowest, desktop]) {
    await page.setViewportSize(size);
    const held = await holdAnswers(page, `**/api/c/${gamma.slug}/perks`);
    await page.goto('about:blank');
    await page.goto(`/${gamma.slug}/perks`);
    await held.requested;
    const where = () =>
      Promise.all(
        [title(page, 'Perks'), button(page, 'List a perk')].map((one) =>
          one.evaluate((element) => element.getBoundingClientRect().top),
        ),
      );
    const before = await where();
    held.answer(true);
    await expect(perk(page, 'Lab tour')).toBeVisible();
    expect(await where(), `${size.width} wide`).toEqual(before);
    await page.unroute(`**/api/c/${gamma.slug}/perks`);
  }
});

test('Perks that could not be loaded say so, and come with Try again', async ({
  page,
  perks: { gamma },
}) => {
  const held = await holdAnswers(page, `**/api/c/${gamma.slug}/perks`);
  await page.goto(`/${gamma.slug}/perks`);
  await held.requested;
  held.answer(false);
  await expect(page.getByText('Perks could not be loaded.')).toBeVisible();
  await page.unroute(`**/api/c/${gamma.slug}/perks`);
  await button(page, 'Try again').click();
  await expect(perk(page, 'Lab tour')).toBeVisible();
});

test('The confirm sheet keeps Tab inside it, and Cancel gives the keyboard back to Confirm @phone', async ({
  page,
  perks: { gamma },
}) => {
  await page.setViewportSize(narrowest);
  await openPerks(page, gamma);
  await button(perk(page, 'Lab tour'), 'Ask for it').click();
  await gamma.signInAs('greta');
  await openPerks(page, gamma);
  const confirm = button(request(page, names.nora), 'Confirm');
  await confirm.click();
  const sheet = page.getByRole('dialog');
  for (let presses = 0; presses < 4; presses++) {
    await page.keyboard.press('Tab');
    expect(await sheet.evaluate((one) => one.contains(document.activeElement))).toBe(true);
  }
  await button(sheet, 'Cancel').click();
  await expect(confirm).toBeFocused();
});
