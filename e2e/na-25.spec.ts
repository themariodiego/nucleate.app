import { meSchema, outboxSchema } from '@nucleate/shared';
import { expect, type Page, type Route } from '@playwright/test';
import { freshMark } from '../scripts/lib/fresh-mark.mjs';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { phone } from '../scripts/lib/screens.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { misfits } from './support/measure';

const places = ['Home', 'Board', 'Focus', 'Rank', 'Events', 'Playbooks', 'Growth'] as const;
// What each place says will appear there, the first step it offers to a member who has not taken
// it, and the part of her profile the step opens with the keyboard on it. Board, Focus, Rank,
// Events, Playbooks and Growth (since story 9.1) have content and first steps of their own.
type EmptyPlace = Exclude<
  (typeof places)[number],
  'Board' | 'Focus' | 'Rank' | 'Events' | 'Playbooks' | 'Growth'
>;
const emptyStates: Record<EmptyPlace, [string, string, string]> = {
  Home: ['Your tasks and your week will be here.', 'Fill in your profile', 'A line about you'],
};
const onPhone = { width: phone.viewport.width, height: phone.viewport.height };

const rail = (page: Page) => page.getByRole('navigation', { name: 'Places' });
const more = (page: Page) => page.getByRole('button', { name: 'More' });
const sheet = (page: Page) => page.getByRole('dialog', { name: 'More' });
const title = (page: Page, words: string) => page.getByRole('heading', { level: 1, name: words });

test('AC1: a rail with the seven places on a computer, a bottom bar and a More sheet on a phone', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto('/alpha/home');

  await test.step('On a computer: Home and Board in the rail', async () => {
    const links = rail(page).getByRole('link');
    await expect(links).toHaveText([...places]);
    for (const place of places.slice(0, 2))
      await expect(closeUp(links.getByText(place))).toBeVisible();
    await expectNoAccessibilityViolations(page);
    // The rail begins at the window's top, where a caption lies by default.
    await caption(page, 'On a computer: Home and Board in the rail', 'bottom');
  });
  await test.step('Then Focus and Rank', async () => {
    for (const place of places.slice(2, 4)) {
      await expect(closeUp(rail(page).getByRole('link', { name: place }))).toBeVisible();
    }
  });
  await test.step('Then Events, Playbooks and Growth, and no bar', async () => {
    for (const place of places.slice(4)) {
      await expect(closeUp(rail(page).getByRole('link', { name: place }))).toBeVisible();
    }
    await expect(more(page)).toHaveCount(1);
  });
  await test.step('Her photo at the foot of the rail: her profile and Sign out', async () => {
    await more(page).click();
    // Since stories 2.5 and 2.6, People and Teams stand between her name and her profile, which no
    // one close-up holds any more. The close-up is on the two things the step is about.
    await expect(sheet(page).getByText('Alma Example')).toBeVisible();
    await expect(closeUp(sheet(page).getByRole('link', { name: 'Your profile' }))).toBeVisible();
    await expect(closeUp(sheet(page).getByRole('button', { name: 'Sign out' }))).toBeVisible();
    // The places are in the rail, and not offered twice.
    await expect(sheet(page).getByRole('link', { name: 'Events' })).toBeHidden();
  });
  await test.step('On a phone: Home, Board, Focus, Rank and More in a bar', async () => {
    await page.keyboard.press('Escape');
    await page.setViewportSize(onPhone);
    const bar = rail(page);
    await expect(bar.getByRole('link')).toHaveText(places.slice(0, 4));
    await expect(closeUp(bar)).toBeVisible();
    await expect(closeUp(more(page))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('More opens a sheet: Events, Playbooks and Growth', async () => {
    await more(page).click();
    for (const place of places.slice(4)) {
      await expect(closeUp(sheet(page).getByRole('link', { name: place }))).toBeVisible();
    }
    await expect(sheet(page).getByRole('link', { name: 'Your profile' })).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: the place I am in is marked, and the back button works everywhere', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto('/alpha/home');
  const marked = (place: string) => rail(page).getByRole('link', { name: place });
  const walk = ['Board', 'Focus', 'Rank', 'Events'] as const;

  await test.step('At Home, Home is marked in the rail', async () => {
    await expect(closeUp(marked('Home'))).toHaveAttribute('aria-current', 'page');
    await expect(rail(page).locator('[aria-current="page"]')).toHaveCount(1);
    await caption(page, 'At Home, Home is marked in the rail', 'bottom');
  });
  for (const place of walk) {
    await test.step(`She opens ${place}: it is marked, at its own address`, async () => {
      await marked(place).click();
      await expect(page).toHaveURL(`/alpha/${place.toLowerCase()}`);
      await expect(title(page, place)).toBeVisible();
      await expect(closeUp(marked(place))).toHaveAttribute('aria-current', 'page');
      await caption(page, `She opens ${place}: it is marked, at its own address`, 'bottom');
    });
  }
  for (const [at, place] of ['Rank', 'Focus', 'Board', 'Home'].entries()) {
    await test.step(`Back ${at + 1} of 4: ${place}, marked, and again after a reload`, async () => {
      await page.goBack();
      await expect(page).toHaveURL(`/alpha/${place.toLowerCase()}`);
      await page.reload();
      await expect(title(page, place)).toBeVisible();
      await expect(closeUp(marked(place))).toHaveAttribute('aria-current', 'page');
      await caption(page, `Back ${at + 1} of 4: ${place}, marked after a reload too`, 'bottom');
    });
  }
  await test.step('Her profile, a member’s page, and back', async () => {
    await page.goto('/alpha/profile');
    await expect(title(page, 'Your profile')).toBeVisible();
    await page.getByRole('button', { name: 'See how others see you' }).click();
    await expect(title(page, 'Alma Example')).toBeVisible();
    await page.goBack();
    await expect(closeUp(title(page, 'Your profile'))).toBeVisible();
    await page.goBack();
    await expect(closeUp(title(page, 'Home'))).toBeVisible();
    await caption(page, 'Her profile, a member’s page, and back to Home', 'bottom');
  });
  await test.step('An address Alpha does not have: words of its own', async () => {
    await page.goto('/alpha/somewhere');
    await expect(closeUp(title(page, 'There is no page here'))).toBeVisible();
    await expect(closeUp(page.getByText('Choose a place to go on.'))).toBeVisible();
    await expect(rail(page)).toBeVisible();
    await caption(page, 'An address Alpha does not have: words of its own', 'bottom');
  });
  await test.step('Back, then another chapter’s address: nothing of it', async () => {
    await page.goBack();
    await expect(title(page, 'Home')).toBeVisible();
    await page.goto('/beta/board');
    await expect(closeUp(title(page, 'There is no chapter here for you'))).toBeVisible();
    await expect(rail(page)).toHaveCount(0);
  });
  await page.goto('/alpha/home');
  await page.setViewportSize(onPhone);
  await test.step('On a phone: Playbooks, behind More, and More marked', async () => {
    await more(page).click();
    await sheet(page).getByRole('link', { name: 'Playbooks' }).click();
    await expect(page).toHaveURL('/alpha/playbooks');
    await expect(sheet(page)).toBeHidden();
    await expect(title(page, 'Playbooks')).toBeVisible();
    await expect(closeUp(more(page))).toHaveAttribute('aria-current', 'true');
  });
  await test.step('The sheet marks Playbooks; Back closes the sheet', async () => {
    await more(page).click();
    const playbooks = sheet(page).getByRole('link', { name: 'Playbooks' });
    await expect(closeUp(playbooks)).toHaveAttribute('aria-current', 'page');
    await page.goBack();
    await expect(sheet(page)).toBeHidden();
    await expect(page).toHaveURL('/alpha/playbooks');
    await expect(closeUp(title(page, 'Playbooks'))).toBeVisible();
  });
  await test.step('Back again: Home, where she came from', async () => {
    await page.goBack();
    await expect(page).toHaveURL('/alpha/home');
    await expect(closeUp(rail(page).getByRole('link', { name: 'Home' }))).toHaveAttribute(
      'aria-current',
      'page',
    );
  });
});

test('AC3: every place says what will appear there and what I can do first', async ({
  page,
  as,
}) => {
  await as('alpha.member2');
  await page.goto('/alpha/home');
  const emptyPlaces = Object.keys(emptyStates) as EmptyPlace[];
  for (const place of emptyPlaces) {
    await test.step(`${place}: what will appear, and a first step`, async () => {
      await rail(page).getByRole('link', { name: place }).click();
      await expect(title(page, place)).toBeVisible();
      const [toCome, firstStep] = emptyStates[place];
      await expect(closeUp(page.getByText(toCome, { exact: true }))).toBeVisible();
      await expect(closeUp(page.getByRole('button', { name: firstStep }))).toBeVisible();
      await expectNoAccessibilityViolations(page);
    });
  }
  await test.step('Focus has content since story 7.1: it asks what she is working on, and starts a session', async () => {
    await rail(page).getByRole('link', { name: 'Focus' }).click();
    await expect(title(page, 'Focus')).toBeVisible();
    await expect(closeUp(page.getByLabel('What are you working on?'))).toBeVisible();
    await expect(closeUp(page.getByRole('button', { name: 'Start session' }))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Events offers upcoming dates and a way to open one', async () => {
    await rail(page).getByRole('link', { name: 'Events' }).click();
    await expect(title(page, 'Events')).toBeVisible();
    const upcoming = page.getByRole('list', { name: 'Upcoming events' });
    await expect(
      closeUp(upcoming.getByRole('link', { name: 'Winter welcome evening' })),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Playbooks offers chapter guides and a search', async () => {
    await rail(page).getByRole('link', { name: 'Playbooks' }).click();
    await expect(title(page, 'Playbooks')).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Search playbooks' })).toBeVisible();
    await expect(closeUp(page.getByRole('link', { name: 'Prepare a meetup room' }))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Board has content since story 3.1: its tasks, and a first step of its own', async () => {
    await rail(page).getByRole('link', { name: 'Board' }).click();
    await expect(title(page, 'Board')).toBeVisible();
    await expect(closeUp(page.getByRole('button', { name: 'Suggest a task' }))).toBeVisible();
    const open = page.getByRole('list', { name: 'Open tasks' });
    await expect(open.getByRole('link').first()).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
  for (const place of emptyPlaces) {
    await test.step(`${place}’s first step: her profile, at what it names`, async () => {
      await page.goto(`/alpha/${place.toLowerCase()}`);
      const [, firstStep, part] = emptyStates[place];
      await page.getByRole('button', { name: firstStep, exact: true }).click();
      await expect(page).toHaveURL(/\/alpha\/profile#/);
      const named =
        part === 'Add a photo'
          ? page.getByRole('button', { name: part, exact: true })
          : page.getByLabel(part, { exact: true });
      await expect(closeUp(named)).toBeFocused();
      await expect(named).toBeInViewport();
    });
  }
  await test.step('On a phone too: Home, under the logo', async () => {
    await page.setViewportSize(onPhone);
    await page.goto('/alpha/home');
    await expect(closeUp(page.getByText(emptyStates.Home[0]))).toBeVisible();
    await expect(closeUp(page.getByRole('button', { name: 'Fill in your profile' }))).toBeVisible();
    expect(await misfits(page)).toEqual([]);
  });
});

test('AC4: a page that is not for my role says so plainly instead of an error', async ({
  page,
  as,
}) => {
  const forLeads = title(page, 'This page is for leads');
  for (const [person, who] of [
    ['alpha.member1', 'Alma, a member'],
    ['alpha.coordinator', 'Aksel, a coordinator'],
  ] as const) {
    await test.step(`${who}: no Invitations behind More`, async () => {
      await as(person);
      await page.goto('/alpha/home');
      await more(page).click();
      // Where the way to the page would stand: between her profile and Sign out.
      await expect(closeUp(sheet(page).getByRole('link', { name: 'Your profile' }))).toBeVisible();
      await expect(closeUp(sheet(page).getByRole('button', { name: 'Sign out' }))).toBeVisible();
      await expect(sheet(page).getByRole('link', { name: 'Invitations' })).toHaveCount(0);
    });
    await test.step('At its address: whose page it is, in plain words', async () => {
      await page.goto('/alpha/invitations');
      await expect(closeUp(forLeads)).toBeVisible();
      await expect(
        closeUp(page.getByText(/^Only a lead of Alpha can invite people\./)),
      ).toBeVisible();
      await expect(page.getByRole('main')).not.toContainText(/error|could not|403/i);
      await expect(rail(page)).toBeVisible();
      await expect(page.getByLabel('Email addresses')).toHaveCount(0);
      await expectNoAccessibilityViolations(page);
    });
  }
  await test.step('Asta, a lead: Invitations behind More, and the page is hers', async () => {
    await as('alpha.lead');
    await page.goto('/alpha/home');
    await more(page).click();
    await sheet(page).getByRole('link', { name: 'Invitations' }).click();
    await expect(closeUp(title(page, 'Invitations'))).toBeVisible();
    await expect(closeUp(page.getByLabel('Email addresses'))).toBeEditable();
  });
  await test.step('Should the server say it is not hers, the same plain page', async () => {
    await page.route('**/api/c/alpha/invitations', (route) => route.fulfill({ status: 403 }));
    await page.reload();
    await expect(closeUp(forLeads)).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText(/error|could not|403/i);
    // What the page knew of her role a moment ago is not said: the server knows better.
    await expect(page.getByRole('main')).not.toContainText('You are a lead');
  });
});

test('The More sheet by keyboard and by touch: in, around, out, and back where it was', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.setViewportSize(onPhone);
  await page.goto('/alpha/home');
  await more(page).focus();
  await page.keyboard.press('Enter');
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page).getByRole('link', { name: 'Events' })).toBeFocused();
  // The page behind the sheet cannot be reached: after the sheet's last control the keyboard
  // leaves the page for the browser's own controls, as from any page, and comes back to the sheet.
  for (let press = 0; press < 12; press += 1) {
    await page.keyboard.press('Tab');
    const on = await page.evaluate(() => {
      const active = document.activeElement;
      return active === document.body || active?.closest('dialog') !== null;
    });
    expect(on, `Tab ${press + 1}`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toBeHidden();
  await expect(more(page)).toBeFocused();
  await expect(page).toHaveURL('/alpha/home');

  await more(page).click();
  await expect(sheet(page)).toBeVisible();
  // A press on the dimmed page above the sheet.
  await page.mouse.click(onPhone.width / 2, 24);
  await expect(sheet(page)).toBeHidden();
  await page.goBack();
  await expect(page).not.toHaveURL('/alpha/home');

  // Every way in the bar and the sheet is at least 44 pixels each way.
  await page.goto('/alpha/home');
  await more(page).click();
  // The sheet keeps its card's room under its last control.
  const signOut = await sheet(page).getByRole('button', { name: 'Sign out' }).boundingBox();
  expect(onPhone.height - (signOut?.y ?? 0) - (signOut?.height ?? 0)).toBeGreaterThanOrEqual(20);
  for (const target of await page.locator('nav a, nav button, dialog a, dialog button').all()) {
    if (!(await target.isVisible())) continue;
    const box = await target.boundingBox();
    expect(
      Math.min(box?.width ?? 0, box?.height ?? 0),
      await target.innerText(),
    ).toBeGreaterThanOrEqual(44);
  }
});

test('A place while the chapter answers, when it fails, and after Try again: the rail stays put', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  const held: Route[] = [];
  await page.route('**/api/c/alpha/me', (route) => void held.push(route));
  await page.goto('/alpha/board');
  await expect(page.locator('main[aria-busy="true"]')).toBeVisible();
  const before = await rail(page).boundingBox();
  await expect(rail(page).getByRole('link', { name: 'Board' })).toHaveAttribute(
    'aria-current',
    'page',
  );
  // Nothing of the chapter stands in the rail while it waits: the places, and nothing else.
  await expect(page.locator('aside')).toHaveText(places.join(''));
  // In the local app React asks twice, to show that asking again changes nothing; never more.
  await expect.poll(() => held.length).toBeGreaterThan(0);
  expect(held.length).toBeLessThanOrEqual(2);
  for (const route of held.splice(0)) await route.abort();

  await expect(title(page, 'This screen could not be loaded')).toBeVisible();
  expect(await rail(page).boundingBox()).toEqual(before);
  await page.unroute('**/api/c/alpha/me');
  await page.getByRole('button', { name: 'Try again' }).press('Enter');
  await expect(title(page, 'Board')).toBeVisible();
  // The keyboard is on the screen's main content, never on nothing.
  await expect(page.getByRole('main')).toBeFocused();
  expect(await rail(page).boundingBox()).toEqual(before);

  // Asked once for the chapter: three places further on, it is not asked again.
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/c/alpha/me')) asked.push(request.url());
  });
  for (const place of ['Focus', 'Events', 'Growth']) {
    await rail(page).getByRole('link', { name: place }).click();
    await expect(title(page, place)).toBeVisible();
  }
  expect(asked).toEqual([]);
});

// A chapter of its own, started as `pnpm chapter:create` does, with the longest names it takes.
const { SEED_TOKEN, OPERATOR_TOKEN } = readSettings();
const longChapter = 'The Biochemistry and Life Sciences Society of Copenhagen Uni';
const longName = 'Maximiliane Alexandra Konstantinopoulou-Wolfeschlegelsteiner';

/** Starts a chapter and opens its lead's invitation: she stands at its name step. */
async function ownChapter(page: Page, name = 'Gamma') {
  const mark = freshMark();
  const [slug, lead] = [`gamma-${mark}`, `lead.${mark}@nucleate.test`];
  const started = await page.request.post('/api/operator/chapters', {
    headers: { Authorization: `Bearer ${OPERATOR_TOKEN}` },
    data: { name, slug, country: 'DK', lead },
  });
  expect(started.status()).toBe(201);
  const outbox = await page.request.get(`/api/demo/outbox?to=${lead}`, {
    headers: { Authorization: `Bearer ${SEED_TOKEN}` },
  });
  await page.goto(outboxSchema.parse(await outbox.json())[0]?.link ?? '');
  await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
  await expect(title(page, `Welcome to ${name}`)).toBeVisible();
  return slug;
}

test('The name step stands alone, and the longest names fit the sheet at 320, 390 and 1440', async ({
  page,
}) => {
  await ownChapter(page, longChapter);
  // Nothing around the step leads past it.
  await expect(page.getByRole('navigation')).toHaveCount(0);
  await expect(more(page)).toHaveCount(0);

  await page.getByLabel('Name', { exact: true }).fill(longName);
  await page.keyboard.press('Enter');
  await expect(title(page, 'Home')).toBeFocused();
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByText(`You are signed in as ${longName}`)).toBeVisible();
    expect(await misfits(page), `Home at ${width}`).toEqual([]);
    await more(page).click();
    await expect(sheet(page).getByText(longName)).toBeVisible();
    expect(await misfits(page), `the sheet at ${width}`).toEqual([]);
    await page.keyboard.press('Escape');
  }
});

// From the first review: moving between places loads nothing anew, so what a member saves is what
// every screen of the shell shows from then on, without the chapter being asked again.
test('What she saves is what she finds: her profile, Home, the sheet and the rail', async ({
  page,
}) => {
  await ownChapter(page);
  await page.getByLabel('Name', { exact: true }).fill('Gudrun Example');
  await page.keyboard.press('Enter');
  await expect(title(page, 'Home')).toBeFocused();
  const asked: string[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/me')) asked.push(request.method());
  });

  await page.getByRole('button', { name: 'Fill in your profile' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Gudrun Sample');
  await page.getByLabel('A line about you', { exact: true }).fill('Biotech student');
  await page.getByLabel('Skills you have', { exact: true }).fill('Writing');
  await page.getByLabel('Skills you want to build', { exact: true }).fill('Design');
  await page.getByLabel('Add a photo').setInputFiles({
    name: 'grey.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==',
      'base64',
    ),
  });
  await expect(page.getByRole('button', { name: 'Remove photo' })).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Profile saved.')).toBeVisible();

  await rail(page).getByRole('link', { name: 'Rank' }).click();
  await rail(page).getByRole('link', { name: 'Home' }).click();
  await expect(
    page.getByText('You are signed in as Gudrun Sample, a lead of Gamma.'),
  ).toBeVisible();
  // Her photo at the rail's foot, on More.
  await expect(more(page).locator('img')).toHaveCount(1);
  await more(page).click();
  await expect(sheet(page).getByText('Gudrun Sample')).toBeVisible();
  await sheet(page).getByRole('link', { name: 'Your profile', exact: true }).click();
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Gudrun Sample');
  await expect(page.getByLabel('Skills you have', { exact: true })).toHaveValue('Writing');
  // A place's first step now offers a change of what she added. (Board offered her skills until
  // story 3.1 gave it content of its own, Rank her photo until story 8.2, and Growth her wants until story 9.1.)
  await rail(page).getByRole('link', { name: 'Home' }).click();
  await expect(
    page.getByRole('button', { name: 'Change your profile', exact: true }),
  ).toBeVisible();
  // Only the saves were sent: the chapter was not asked who she is again.
  expect(asked.filter((method) => method === 'GET')).toEqual([]);
});

// From the first review: More is the member's, and comes with them.
test('On a phone, More is not there until the chapter has said who she is', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.setViewportSize(onPhone);
  const held: Route[] = [];
  await page.route('**/api/c/alpha/me', (route) => void held.push(route));
  await page.goto('/alpha/home');
  await expect(rail(page).getByRole('link', { name: 'Home' })).toBeVisible();
  await expect(more(page)).toHaveCount(0);
  const entries = await page.evaluate(() => history.length);
  for (const route of held.splice(0)) await route.continue();
  await page.unroute('**/api/c/alpha/me');
  await expect(title(page, 'Home')).toBeVisible();
  await expect(more(page)).toBeVisible();
  await expect(sheet(page)).toBeHidden();
  expect(await page.evaluate(() => history.length)).toBe(entries);
});

// From the first review: Sign out from the sheet, and Back finds nothing of the session that ended.
test('After Sign out, Back shows nothing of the chapter, also from the browser’s cache', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  const signedIn = page.getByText('You are signed in as Alma Example, a member of Alpha.');
  const signIn = page.getByRole('heading', { name: 'Sign in to your chapter' });
  await test.step('Board, then Home; she signs out from More', async () => {
    await page.goto('/alpha/board');
    await rail(page).getByRole('link', { name: 'Home' }).click();
    await expect(signedIn).toBeVisible();
    await more(page).click();
    await sheet(page).getByRole('button', { name: 'Sign out' }).click();
    await expect(closeUp(signIn)).toBeVisible();
  });
  await test.step('Back, twice: nothing of Alpha', async () => {
    for (const step of [1, 2]) {
      await page.goBack();
      await expect(closeUp(signIn), `Back ${step}`).toBeVisible();
      await expect(page.getByText(/Alma|Alpha/)).toHaveCount(0);
    }
  });
  // A browser keeps a page it leaves and shows it again on Back, as it was. The suite's Chromium
  // keeps none, and the local app's live reloading keeps any browser from it, so the page is told
  // what such a browser tells it, once its session has ended elsewhere.
  await test.step('A page the browser kept, shown again: it asks anew', async () => {
    await as('alpha.member1');
    await page.goto('/alpha/home');
    await expect(signedIn).toBeVisible();
    const ended = await page.request.delete('/api/session', {
      headers: { Origin: test.info().project.use.baseURL ?? '' },
    });
    expect(ended.status()).toBe(204);
    // Left for the cache, the page hides what it shows, so that nothing of it is painted again.
    await page.evaluate(() => {
      dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    });
    await expect(page.locator('body')).toBeHidden();
    await page.evaluate(() => {
      dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await expect(closeUp(signIn)).toBeVisible();
    await expect(page.getByText(/Alma|Alpha/)).toHaveCount(0);
  });
});

// From the first review: the step for a name stands before every address of the chapter.
test('The name step before Board, Invitations and a member’s page, and after it that page', async ({
  page,
}) => {
  const slug = await ownChapter(page);
  const lead = meSchema.parse(await (await page.request.get(`/api/c/${slug}/me`)).json());
  // At each address the step, with nothing around it that leads past it.
  for (const address of ['board', 'invitations', `people/${lead.member.id}`]) {
    await page.goto(`/${slug}/${address}`);
    await expect(title(page, 'Welcome to Gamma'), address).toBeVisible();
    await expect(page.getByRole('navigation')).toHaveCount(0);
    await expect(more(page)).toHaveCount(0);
  }
  // Her name said at the last: the page she asked for, her own, with the keyboard on its title.
  await page.getByLabel('Name', { exact: true }).fill('Gudrun Example');
  await page.keyboard.press('Enter');
  await expect(title(page, 'Gudrun Example')).toBeFocused();
  await expect(rail(page)).toBeVisible();
});

test('The sheet, closed twice in one gesture, steps back once; on a computer it starts on its first drawn link, People', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto('/alpha/board');
  await rail(page).getByRole('link', { name: 'Home' }).click();
  await more(page).click();
  // The first of the chapter's pages since story 2.5: the places before it are in the rail.
  await expect(sheet(page).getByRole('link', { name: 'People', exact: true })).toBeFocused();
  // A double click on the dimmed page: two closes before the first has stepped back.
  await page.mouse.dblclick(640, 16);
  await expect(sheet(page)).toBeHidden();
  await expect(page).toHaveURL('/alpha/home');
  await page.goBack();
  await expect(page).toHaveURL('/alpha/board');

  // On a phone the bar stands on the foot of the window, with Focus in its middle.
  await page.setViewportSize(onPhone);
  const bar = await rail(page).boundingBox();
  expect((bar?.y ?? 0) + (bar?.height ?? 0)).toBe(onPhone.height);
  const focus = await rail(page).getByRole('link', { name: 'Focus', exact: true }).boundingBox();
  expect((focus?.x ?? 0) + (focus?.width ?? 0) / 2).toBeCloseTo(onPhone.width / 2, 0);
});

// Carried to this story from the reviews of story 1.3 and the gate of Epic 1: the way in.
test('The way in: words while it waits, a limit to the wait, and the keyboard after Try again', async ({
  page,
}) => {
  await page.clock.install();
  const held: Route[] = [];
  await page.route('**/api/session', (route) => void held.push(route));
  await test.step('Waiting: the logo, and an empty card', async () => {
    await page.goto('/');
    await expect(page.locator('main[aria-busy="true"]')).toBeVisible();
    // A screen reader hears that the card is on its way; nothing is drawn for it.
    await expect(page.getByText('Loading', { exact: true })).toHaveCount(1);
    await expect(page.getByText('Loading', { exact: true })).not.toBeInViewport();
  });
  await test.step('No answer in 20 seconds: said so', async () => {
    await page.clock.fastForward(20_000);
    await expect(closeUp(title(page, 'This screen could not be loaded'))).toBeVisible();
  });
  await test.step('Try again: the keyboard on the screen', async () => {
    await page.unroute('**/api/session');
    for (const route of held.splice(0)) await route.abort().catch(() => undefined);
    await page.getByRole('button', { name: 'Try again' }).press('Enter');
    await expect(
      closeUp(page.getByRole('heading', { name: 'Sign in to your chapter' })),
    ).toBeVisible();
    await expect(page.getByRole('main')).toBeFocused();
  });
});

test('A press on a demo person goes straight to their chapter, not by the way in', async ({
  page,
}) => {
  const went: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) went.push(new URL(frame.url()).pathname);
  });
  await page.goto('/demo');
  await page.getByRole('button', { name: /^Alma Example/ }).click();
  await expect(page).toHaveURL('/alpha/home');
  await expect(title(page, 'Home')).toBeVisible();
  // The page and the router each note an address once more, in the page: never the way in.
  expect(went).not.toContain('/');
  expect(went.at(-1)).toBe('/alpha/home');
});

// From the second review: the page behind the sheet stays where it was.
test('Opened low on a long page, the sheet leaves the page behind it where it was', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  for (const window of [onPhone, { width: 1440, height: 900 }]) {
    await page.setViewportSize(window);
    await page.goto('/alpha/profile');
    await expect(title(page, 'Your profile')).toBeVisible();
    await page.evaluate(() => {
      scrollTo(0, document.documentElement.scrollHeight);
    });
    const low = await page.evaluate(() => scrollY);
    expect(low, `scrolled down at ${window.width}`).toBeGreaterThan(100);
    await more(page).click();
    await expect(sheet(page)).toBeVisible();
    expect(await page.evaluate(() => scrollY), `open at ${window.width}`).toBe(low);
    // Once the step back has landed on the page under the sheet: before it, the position is read
    // too early, and the next address would race the step.
    await closeTheSheet(page);
    expect(await page.evaluate(() => scrollY), `closed at ${window.width}`).toBe(low);
  }
});

// From the second review: nobody at a member's address, in one's own chapter and outside it.
test('Nobody at a member’s address: beside the rail, words for where she is; elsewhere, the way to her chapter', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.goto(`/alpha/people/${crypto.randomUUID()}`);
  await expect(title(page, 'There is nobody here')).toBeVisible();
  await expect(rail(page)).toBeVisible();
  await expect(
    page.getByText('Nobody you can see has this address. Check it, or choose a place to go on.'),
  ).toBeVisible();
  await expect(page.getByText(/go to your chapter/i)).toHaveCount(0);
  // Another chapter's member's address: no rail, and the way to her own chapter.
  await page.goto(`/beta/people/${crypto.randomUUID()}`);
  await expect(title(page, 'There is nobody here')).toBeVisible();
  await expect(rail(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Go to your chapter' })).toBeVisible();
});

// From the second review: what the bar's and the rail's edges must not cut.
test('The rail’s foot within reach at 1280 by 600, and the bar’s focus rings inside the window', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/alpha/home');
  await expect(more(page)).toBeInViewport({ ratio: 1 });

  await page.setViewportSize(onPhone);
  for (const place of ['Home', 'Focus']) {
    const link = rail(page).getByRole('link', { name: place, exact: true });
    await link.focus();
    // The ring's box: an outline drawn inside the link, or around the disc, never past the window.
    const ring = await link.evaluate((element) => {
      const drawn = [element, ...element.querySelectorAll('*')].find(
        (part) => getComputedStyle(part).outlineStyle !== 'none',
      );
      if (!drawn) return undefined;
      const style = getComputedStyle(drawn);
      const out = parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset);
      const box = drawn.getBoundingClientRect();
      return { bottom: box.bottom + out, onTheDisc: drawn !== element };
    });
    expect(ring, place).toBeDefined();
    expect(ring?.bottom ?? Infinity, place).toBeLessThanOrEqual(onPhone.height);
    if (place === 'Focus') expect(ring?.onTheDisc).toBe(true);
  }
});

// From the third look: while a sheet is open the page behind it cannot be scrolled.
/** Scrolls Your profile to its foot, opens More, and answers where the page stands. */
async function sheetOpenLow(page: Page) {
  await page.goto('/alpha/profile');
  await expect(title(page, 'Your profile')).toBeVisible();
  await page.evaluate(() => {
    scrollTo(0, document.documentElement.scrollHeight);
  });
  const low = await page.evaluate(() => scrollY);
  expect(low).toBeGreaterThan(100);
  const card = await page.getByRole('main').locator('> :last-child').boundingBox();
  await more(page).click();
  await expect(sheet(page)).toBeVisible();
  return { low, card };
}

/** Closes the sheet with Escape, and waits for the step back to the page under it. */
async function closeTheSheet(page: Page) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !('more' in (history.state ?? {})));
  await expect(sheet(page)).toBeHidden();
}

test('On a computer the wheel and PageUp leave the page behind the sheet where it was', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  await page.setViewportSize({ width: 1440, height: 900 });
  const { low, card } = await test.step('Her profile, low, and More open', () =>
    sheetOpenLow(page));
  await test.step('The wheel and PageUp: the page stays', async () => {
    // Nothing moves sideways as the page's scrollbar goes. The suite's Chromium draws none, so the
    // room a scrollbar takes is held as well: kept on a computer whether or not there is one.
    expect(await page.getByRole('main').locator('> :last-child').boundingBox()).toEqual(card);
    expect(
      await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarGutter),
    ).toBe('stable');
    await page.mouse.move(100, 100);
    await page.mouse.wheel(0, -400);
    await page.keyboard.press('PageUp');
    await page.waitForTimeout(300); // a wheel's scroll is animated: give it the time it would take
    expect(await page.evaluate(() => scrollY)).toBe(low);
  });
  await test.step('Closed: still where it was', async () => {
    await closeTheSheet(page);
    expect(await page.evaluate(() => scrollY)).toBe(low);
  });
});

test.describe('On a touch screen', () => {
  // A window of a phone's size that takes touch; at the computer's own pixel density, as every
  // phone step of this spec is filmed, so that the film's captions are drawn for its frame.
  test.use({ hasTouch: true, viewport: onPhone });
  test('a drag on the sheet or on the dimmed page leaves the page behind where it was', async ({
    page,
    as,
  }) => {
    await as('alpha.member1');
    const touch = await page.context().newCDPSession(page);
    /** A finger put down at one height and moved to another, as the browser receives it. */
    const drag = async (from: number, to: number) => {
      const at = (y: number) => [{ x: 195, y }];
      await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(from) });
      for (let step = 1; step <= 10; step += 1) {
        const y = from + ((to - from) * step) / 10;
        await touch.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(y) });
      }
      await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    };
    await test.step('With no sheet, a drag scrolls her profile', async () => {
      await page.goto('/alpha/profile');
      await expect(title(page, 'Your profile')).toBeVisible();
      await drag(600, 200);
      await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
    });
    const { low } = await test.step('Low on her profile, More open', () => sheetOpenLow(page));
    await test.step('A drag on the dimmed page, then on the sheet', async () => {
      for (const [from, to, where] of [
        [60, 400, 'the dimmed page above the sheet'],
        [700, 820, 'the sheet itself'],
      ] as const) {
        await drag(from, to);
        await page.waitForTimeout(600); // a drag's scroll runs on after the finger lifts
        expect(await page.evaluate(() => scrollY), where).toBe(low);
      }
    });
    await test.step('Closed: the page where it was', async () => {
      await closeTheSheet(page);
      expect(await page.evaluate(() => scrollY)).toBe(low);
    });
  });
});

test('The components page’s sheet holds the page behind it too', async ({ page }) => {
  await test.step('The components page’s sheet, and the wheel', async () => {
    await page.goto('/components');
    const open = page.getByRole('button', { name: 'Open a sheet' });
    await open.scrollIntoViewIfNeeded();
    const at = await page.evaluate(() => scrollY);
    expect(at).toBeGreaterThan(100);
    await open.click();
    await expect(page.getByRole('dialog', { name: 'Sheet' })).toBeVisible();
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300); // a wheel's scroll is animated: give it the time it would take
    expect(await page.evaluate(() => scrollY)).toBe(at);
  });
});

// From the third look: in a short window nothing lies over the rail's places.
test('In a short window every place in the rail is whole: Tab to Growth finds Growth, and Growth’s page marks it', async ({
  page,
  as,
}) => {
  await as('alpha.member1');
  for (const window of [
    { width: 1280, height: 600 },
    { width: 1024, height: 560 },
  ]) {
    await test.step(`${window.width} by ${window.height}: Tab to Growth`, async () => {
      await page.setViewportSize(window);
      await page.goto('/alpha/home');
      await expect(title(page, 'Home')).toBeVisible();
      const growth = rail(page).getByRole('link', { name: 'Growth' });
      // By the keyboard, as a person would: from the top of the page, through the rail.
      await page.keyboard.press('Tab');
      for (
        let press = 0;
        press < 12 && !(await growth.evaluate((link) => link === document.activeElement));
        press += 1
      ) {
        await page.keyboard.press('Tab');
      }
      await expect(growth).toBeFocused();
      const atItsCentre = await growth.evaluate((link) => {
        const box = link.getBoundingClientRect();
        const there = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
        return there !== null && link.contains(there);
      });
      expect(atItsCentre, `at ${window.width} by ${window.height}`).toBe(true);
      await growth.press('Enter');
      await expect(title(page, 'Growth')).toBeVisible();
      await expect(growth).toHaveAttribute('aria-current', 'page');
      await expect(closeUp(growth)).toBeInViewport({ ratio: 1 });
      await expect(more(page)).toBeInViewport({ ratio: 1 });
    });
  }
});
