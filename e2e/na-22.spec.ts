import { meSchema, outboxSchema, photoLimits, profileLimits, type Profile } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { freshMark } from '../scripts/lib/fresh-mark.mjs';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { claudeCallback, connectorClient } from './support/connector-client';
import { closeUp, test } from './support/evidence';
import { misfits } from './support/measure';

// Each test starts a chapter of its own, as `pnpm chapter:create` does, so that the people it names
// and the choices it makes are nobody else's: a demo person's profile is shared by every spec. A
// person comes in by the link in their email, read from the local app's outbox.
const { SEED_TOKEN, OPERATOR_TOKEN } = readSettings();
const bearer = (token = '') => ({ Authorization: `Bearer ${token}` });
const ownPage = () => ({ Origin: test.info().project.use.baseURL ?? '' });

// The browser's time zone, which the profile starts from.
test.use({ timezoneId: 'Europe/Copenhagen' });

async function newestLinkTo(page: Page, email: string) {
  const outbox = await page.request.get(`/api/demo/outbox?to=${email}`, {
    headers: bearer(SEED_TOKEN),
  });
  return outboxSchema.parse(await outbox.json())[0]?.link ?? '';
}

/** Leaves the app's screens first: a screen that finds itself signed out goes to the way in. */
async function signOutHere(page: Page) {
  await page.goto('about:blank');
  await page.context().clearCookies();
}

/** Opens the newest link in somebody's email, in a browser where nobody is signed in. */
async function openTheirLink(page: Page, email: string) {
  await signOutHere(page);
  const link = await newestLinkTo(page, email);
  await page.goto(link);
  const label = link.includes('/invitation#') ? 'Accept invitation' : 'Sign in';
  await page.getByRole('button', { name: label, exact: true }).click();
}

/** Signs somebody who has joined in again, by a sign-in link, as they would. */
async function signInAgain(page: Page, email: string) {
  await signOutHere(page);
  const asked = await page.request.post('/api/sign-in/links', {
    headers: ownPage(),
    data: { email },
  });
  expect(asked.status()).toBe(204);
  await page.goto(await newestLinkTo(page, email));
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL(/\/home$/);
}

/** Starts a chapter and opens its lead's invitation: she arrives at the chapter, with no name yet. */
async function chapterWithItsLead(page: Page, first = 'lead') {
  const mark = freshMark();
  const [slug, lead] = [`gamma-${mark}`, `${first}.${mark}@nucleate.test`];
  const started = await page.request.post('/api/operator/chapters', {
    headers: bearer(OPERATOR_TOKEN),
    data: { name: 'Gamma', slug, country: 'DK', lead },
  });
  expect(started.status()).toBe(201);
  await openTheirLink(page, lead);
  await expect(page).toHaveURL(`/${slug}/home`);
  return { slug, lead, person: (first: string) => `${first}.${mark}@nucleate.test` };
}
type Chapter = Awaited<ReturnType<typeof chapterWithItsLead>>;

const profileOf = (name: string): Profile => ({
  name,
  line: 'Here to make events people remember.',
  work: 'Biochemistry',
  skills: ['Events', 'Writing'],
  wants: ['Fundraising'],
  timeZone: 'Europe/Copenhagen',
  showEmail: false,
});

/** Says who the signed-in person is, as their own page would, without the screen. */
async function named(page: Page, { slug }: Chapter, profile: Profile) {
  const saved = await page.request.put(`/api/c/${slug}/me`, { headers: ownPage(), data: profile });
  expect(saved.status()).toBe(200);
}

/** A photo nobody is in: shapes in the brand's colours, drawn by the browser. */
async function shapes(page: Page): Promise<Buffer> {
  const png = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 400 });
    const draw = canvas.getContext('2d');
    if (!draw) return '';
    draw.fillStyle = 'rgb(166 251 227)';
    draw.fillRect(0, 0, 600, 400);
    draw.fillStyle = 'rgb(4 84 86)';
    draw.beginPath();
    draw.arc(300, 200, 140, 0, 2 * Math.PI);
    draw.fill();
    return canvas.toDataURL('image/png').replace(/^data:image\/png;base64,/, '');
  });
  return Buffer.from(png, 'base64');
}

/** Stops the page's clock, so that a toast stays while the film rests on it. */
const toastsStay = (page: Page) => page.clock.pauseAt(Date.now() + 1_000);

/** What a camera writes into a photo besides the picture, which nothing drawn anew may keep. */
const cameraMark = 'Taken by camera 0000, at 55.68 N 12.57 E';

/**
 * A JPEG as a camera leaves one, under 100 kB: a pattern 600 by 300, black on the left and light
 * grey on the right; an EXIF orientation of 6, which says it is shown a quarter turn clockwise, its
 * left half on top; and the camera's words in a comment. No face: blocks of grey.
 */
async function fromACamera(page: Page): Promise<Buffer> {
  const plain = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 600, height: 300 });
    const draw = canvas.getContext('2d');
    if (!draw) return '';
    draw.fillStyle = 'rgb(0 0 0)';
    draw.fillRect(0, 0, 300, 300);
    draw.fillStyle = 'rgb(200 200 200)';
    draw.fillRect(300, 0, 300, 300);
    return canvas.toDataURL('image/jpeg', 0.9).replace(/^data:image\/jpeg;base64,/, '');
  });
  const jpeg = Buffer.from(plain, 'base64');
  // APP1, "Exif", a little-endian TIFF header, one entry: Orientation (0x0112), SHORT, 6.
  const tiff = [0x49, 0x49, 0x2a, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0];
  const exif = Buffer.from([...Buffer.from('Exif\0\0'), ...tiff, 0, 0, 0, 0]);
  const segment = (marker: number, body: Buffer) =>
    Buffer.concat([Buffer.from([0xff, marker, 0, body.length + 2]), body]);
  const comment = segment(0xfe, Buffer.from(cameraMark));
  return Buffer.concat([jpeg.subarray(0, 2), segment(0xe1, exif), comment, jpeg.subarray(2)]);
}

/** The photo the server keeps for the signed-in member, as it hands it to the chapter. */
async function keptPhoto(page: Page, { slug }: Chapter): Promise<Buffer> {
  const me = meSchema.parse(await (await page.request.get(`/api/c/${slug}/me`)).json());
  const photo = await page.request.get(`/api/c/${slug}/photos/${me.member.photo ?? ''}`);
  expect(photo.headers()['content-type']).toBe('image/jpeg');
  return photo.body();
}

/** A photo as the browser draws it: its size, and whether its top and its bottom on the left are dark. */
const drawnFrom = (page: Page, jpeg: Buffer) =>
  page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));
    const picture = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    const { width, height } = picture;
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const draw = canvas.getContext('2d');
    draw?.drawImage(picture, 0, 0);
    const shade = (y: number) =>
      (draw?.getImageData(40, y, 1, 1).data[0] ?? 0) < 128 ? 'dark' : 'light';
    return { width, height, top: shade(40), bottom: shade(216) };
  }, jpeg.toString('base64'));

const field = (page: Page, label: string) => page.getByLabel(label, { exact: true });
const save = (page: Page, words = 'Save changes') => page.getByRole('button', { name: words });
const photoOf = (page: Page, whose: string) => page.getByRole('img', { name: whose });
const signedInAs = (page: Page, name: string) =>
  page.getByText(`You are signed in as ${name}, a lead of Gamma.`);

test('AC1: on my first sign-in I am asked for my name, and can add the rest', async ({
  page,
  as,
}) => {
  const gamma = await chapterWithItsLead(page);
  const photoInput = page.getByLabel('Add a photo');

  await test.step('A new lead opens her invitation: her name first', async () => {
    await expect(
      closeUp(page.getByRole('heading', { level: 1, name: 'Welcome to Gamma' })),
    ).toBeVisible();
    await expect(closeUp(page.getByText(`You are signed in as ${gamma.lead}`))).toBeVisible();
    await expect(page.getByText(/^You are signed in as .+, a lead of Gamma\.$/)).toHaveCount(1);
    await expect(field(page, 'Name')).toBeFocused();
    await expectNoAccessibilityViolations(page);
  });
  await test.step('A name of spaces only is not a name', async () => {
    await field(page, 'Name').fill('   ');
    await save(page, 'Save and continue').click();
    await expect(closeUp(page.getByText('Enter your name.'))).toBeVisible();
    await expect(field(page, 'Name')).toBeFocused();
  });
  await test.step('On another page of Gamma her name is asked too', async () => {
    await page.goto(`/${gamma.slug}/invitations`);
    await expect(
      closeUp(page.getByRole('heading', { level: 1, name: 'Welcome to Gamma' })),
    ).toBeVisible();
    await expect(page.getByLabel('Email addresses')).toHaveCount(0);
    await page.goto(`/${gamma.slug}/home`);
  });
  await test.step('A file that is not a photo is refused, and says why', async () => {
    const notes = { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') };
    await photoInput.setInputFiles(notes);
    await expect(closeUp(page.getByText(/^This file is not a photo\./))).toBeVisible();
  });
  await test.step('A file over 10 MB is not even read', async () => {
    const huge = Buffer.alloc(10_000_001);
    await photoInput.setInputFiles({ name: 'huge.png', mimeType: 'image/png', buffer: huge });
    await expect(closeUp(page.getByText(/^This photo is larger than 10 MB\./))).toBeVisible();
  });
  await test.step('She adds a photo: it shows at once, in black and white', async () => {
    await photoInput.setInputFiles({
      name: 'shapes.png',
      mimeType: 'image/png',
      buffer: await shapes(page),
    });
    const photo = photoOf(page, 'Your photo');
    await expect(closeUp(photo)).toHaveJSProperty('naturalWidth', 256);
    await expect(photo).toHaveCSS('filter', 'grayscale(1)');
    await expect(page.getByText(/^This file is not a photo\./)).toHaveCount(0);
  });
  await test.step('Her name, a line, her studies and her skills', async () => {
    await field(page, 'Name').fill('Gudrun Example');
    await field(page, 'A line about you').fill('Here to make events people remember.');
    await field(page, 'What you study or work on').fill('Biochemistry');
    await field(page, 'Skills you have').fill('Events, writing, ');
    await field(page, 'Skills you want to build').fill('Fundraising');
    await field(page, 'Skills you want to build').scrollIntoViewIfNeeded();
    await expect(closeUp(field(page, 'Skills you have'))).toHaveValue('Events, writing, ');
    await expect(closeUp(field(page, 'Skills you want to build'))).toHaveValue('Fundraising');
  });
  await test.step('She saves: Home names her', async () => {
    await save(page, 'Save and continue').click();
    await expect(closeUp(signedInAs(page, 'Gudrun Example'))).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeFocused();
  });
  await test.step('Back another day, she goes straight to Home', async () => {
    await signInAgain(page, gamma.lead);
    await expect(closeUp(signedInAs(page, 'Gudrun Example'))).toBeVisible();
  });
  await test.step('Her profile: the photo she added is kept', async () => {
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('link', { name: 'Your profile', exact: true }).click();
    await expect(closeUp(photoOf(page, 'Your photo'))).toHaveJSProperty('naturalWidth', 256);
    // Nobody chose a time zone for her: her profile shows her device's, and keeps none.
    const me = meSchema.parse(await (await page.request.get(`/api/c/${gamma.slug}/me`)).json());
    expect(me.member.timeZone).toBeNull();
  });
  await test.step('Her line and her studies are kept', async () => {
    await expect(closeUp(field(page, 'A line about you'))).toHaveValue(
      'Here to make events people remember.',
    );
    await expect(closeUp(field(page, 'What you study or work on'))).toHaveValue('Biochemistry');
  });
  await test.step('Her skills, and those she wants to build, are kept', async () => {
    await field(page, 'Skills you want to build').scrollIntoViewIfNeeded();
    await expect(closeUp(field(page, 'Skills you have'))).toHaveValue('Events, writing');
    await expect(closeUp(field(page, 'Skills you want to build'))).toHaveValue('Fundraising');
  });
  await test.step('A demo person has a name already, and is not asked', async () => {
    await as('alpha.member1');
    await page.goto('/alpha/home');
    await expect(
      closeUp(page.getByText('You are signed in as Alma Example, a member of Alpha.')),
    ).toBeVisible();
  });
});

test('AC2: I can change these later and choose my time zone', async ({ page }) => {
  await page.clock.install();
  const gamma = await chapterWithItsLead(page);
  await field(page, 'Name').fill('Gudrun Example');
  await save(page, 'Save and continue').click();
  await expect(signedInAs(page, 'Gudrun Example')).toBeVisible();

  await test.step('Her profile: her time zone is her browser’s', async () => {
    await page.getByRole('button', { name: 'More' }).click();
    await page.getByRole('link', { name: 'Your profile', exact: true }).click();
    await expect(page).toHaveURL(`/${gamma.slug}/profile`);
    await expect(closeUp(field(page, 'Name'))).toHaveValue('Gudrun Example');
    await expect(closeUp(field(page, 'Time zone'))).toHaveValue('Europe/Copenhagen');
    await expectNoAccessibilityViolations(page);
  });
  await test.step('She changes her line and chooses Tokyo as her time zone', async () => {
    await field(page, 'A line about you').fill('Events, from Copenhagen and now Tokyo.');
    await field(page, 'Time zone').selectOption('Asia/Tokyo');
    await field(page, 'Time zone').scrollIntoViewIfNeeded();
    await expect(closeUp(field(page, 'Time zone'))).toHaveValue('Asia/Tokyo');
  });
  await test.step('She saves: her profile is saved, as it is kept', async () => {
    await field(page, 'Skills you have').fill(' Events, events,  writing ,');
    await toastsStay(page);
    await save(page).click();
    await expect(closeUp(page.getByRole('status').getByText('Profile saved.'))).toBeVisible();
    // The field now says what was kept: each skill once, tidied.
    await expect(field(page, 'Skills you have')).toHaveValue('Events, writing');
  });
  await test.step('Back on her profile later, the change is kept', async () => {
    await page.clock.resume();
    await page.reload();
    await expect(closeUp(field(page, 'A line about you'))).toHaveValue(
      'Events, from Copenhagen and now Tokyo.',
    );
    await field(page, 'Time zone').scrollIntoViewIfNeeded();
    await expect(closeUp(field(page, 'Time zone'))).toHaveValue('Asia/Tokyo');
    await toastsStay(page);
  });
  await test.step('Twenty-one skills are too many: the field says so', async () => {
    const many = Array.from({ length: 21 }, (_, at) => `Skill ${at + 1}`).join(', ');
    await field(page, 'Skills you have').fill(many);
    await save(page).click();
    await expect(closeUp(page.getByText('List at most 20, each up to 40 letters.'))).toBeVisible();
    await expect(field(page, 'Skills you have')).toBeFocused();
  });
  await test.step('Two quick presses on Save save once', async () => {
    let puts = 0;
    page.on('request', (request) => {
      if (request.method() === 'PUT') puts += 1;
    });
    await field(page, 'Skills you have').fill('Events, writing');
    await save(page).dblclick();
    await expect(closeUp(page.getByText('Profile saved.'))).toBeVisible();
    expect(puts).toBe(1);
  });
  await test.step('A save that fails says so, and keeps what she typed', async () => {
    await page.route(`**/api/c/${gamma.slug}/me`, (route) =>
      route.request().method() === 'PUT' ? route.fulfill({ status: 500 }) : route.fallback(),
    );
    await field(page, 'What you study or work on').fill('Molecular biology');
    await save(page).click();
    await expect(closeUp(page.getByText('Not saved. Try again.'))).toBeVisible();
    await expect(field(page, 'What you study or work on')).toHaveValue('Molecular biology');
  });
  await test.step('She removes her photo: the keyboard is on Add a photo', async () => {
    await page.getByLabel('Add a photo').setInputFiles({
      name: 'shapes.png',
      mimeType: 'image/png',
      buffer: await shapes(page),
    });
    await expect(photoOf(page, 'Your photo')).toHaveJSProperty('naturalWidth', 256);
    await page.getByRole('button', { name: 'Remove photo' }).focus();
    await page.keyboard.press('Enter');
    await expect(closeUp(page.getByRole('button', { name: 'Add a photo' }))).toBeFocused();
    await expect(photoOf(page, 'Your photo')).toHaveCount(0);
  });
  await test.step('A photo refused: the one before comes back', async () => {
    await page.route(`**/api/c/${gamma.slug}/me/photo`, (route) => route.fulfill({ status: 500 }));
    await page.getByLabel('Add a photo').setInputFiles({
      name: 'shapes.png',
      mimeType: 'image/png',
      buffer: await shapes(page),
    });
    await expect(closeUp(page.getByText('Photo not changed. Try again.'))).toBeVisible();
    await expect(photoOf(page, 'Your photo')).toHaveCount(0);
  });
  await test.step('A photo whose answer is lost: the page shows what is kept', async () => {
    await page.unroute(`**/api/c/${gamma.slug}/me/photo`);
    // The server takes it; the answer never reaches the page.
    await page.route(`**/api/c/${gamma.slug}/me/photo`, async (route) => {
      await route.fetch();
      await route.abort();
    });
    await page.getByLabel('Add a photo').setInputFiles({
      name: 'shapes.png',
      mimeType: 'image/png',
      buffer: await shapes(page),
    });
    await expect(closeUp(page.getByText('No answer. This is what is saved.'))).toBeVisible();
    await expect(photoOf(page, 'Your photo')).toHaveJSProperty('naturalWidth', 256);
    await page.getByRole('button', { name: 'Remove photo' }).click();
    await expect(photoOf(page, 'Your photo')).toHaveCount(0);
    // Until the page has asked what is kept, after the remove's answer was lost too.
    await expect(page.getByRole('button', { name: 'Add a photo' })).not.toHaveAttribute(
      'aria-busy',
      'true',
    );
    await expect(photoOf(page, 'Your photo')).toHaveCount(0);
    await page.unroute(`**/api/c/${gamma.slug}/me/photo`);
  });
  await test.step('A save whose answer is lost says it may not be saved', async () => {
    await page.unroute(`**/api/c/${gamma.slug}/me`);
    await page.route(`**/api/c/${gamma.slug}/me`, (route) =>
      route.request().method() === 'PUT' ? route.abort() : route.fallback(),
    );
    await save(page).click();
    await expect(closeUp(page.getByText(/^No answer\. Save again/))).toBeVisible();
  });
});

test('AC3: other members see my name, photo, line and skills, and my email if I choose', async ({
  page,
  as,
}) => {
  const gamma = await chapterWithItsLead(page);
  await named(page, gamma, profileOf('Gudrun Example'));
  const mads = gamma.person('mads');
  const invited = await page.request.post(`/api/c/${gamma.slug}/invitations`, {
    headers: ownPage(),
    data: { people: [{ email: mads, role: 'member' }] },
  });
  expect(invited.status()).toBe(201);

  await test.step('Gudrun adds a photo from a camera: it is kept drawn anew', async () => {
    await page.goto(`/${gamma.slug}/profile`);
    const chosen = await fromACamera(page);
    expect(chosen.length).toBeLessThan(photoLimits.mostBytes);
    await page.getByLabel('Add a photo').setInputFiles({
      name: 'camera.jpg',
      mimeType: 'image/jpeg',
      buffer: chosen,
    });
    await expect(closeUp(photoOf(page, 'Your photo'))).toHaveJSProperty('naturalWidth', 256);
    // Once the server has answered the upload, what it keeps: 256 by 256, turned as the camera
    // said, and nothing of the file.
    await expect(page.getByRole('button', { name: 'Change photo' })).not.toHaveAttribute(
      'aria-busy',
      'true',
    );
    const kept = await keptPhoto(page, gamma);
    expect(kept.includes(cameraMark)).toBe(false);
    expect(kept.includes('Exif')).toBe(false);
    expect(await drawnFrom(page, kept)).toEqual({
      width: 256,
      height: 256,
      top: 'dark',
      bottom: 'light',
    });
  });
  await test.step('Her email is seen by her only, until she chooses', async () => {
    await field(page, 'Who sees your email').scrollIntoViewIfNeeded();
    await expect(closeUp(field(page, 'Who sees your email'))).toHaveValue('only-me');
  });
  const herPage = await test.step('She opens her profile as others see it', async () => {
    await page.getByRole('button', { name: 'See how others see you' }).click();
    await expect(page).toHaveURL(new RegExp(`/${gamma.slug}/people/[0-9a-f-]{36}$`));
    await expect(closeUp(page.getByRole('heading', { level: 1 }))).toHaveText('Gudrun Example');
    return page.url();
  });
  await test.step('Mads, a member, opens her page: her photo and name', async () => {
    await openTheirLink(page, mads);
    await expect(page.getByRole('heading', { name: 'Welcome to Gamma' })).toBeVisible();
    await named(page, gamma, profileOf('Mads Example'));
    await page.goto(herPage);
    await expect(closeUp(photoOf(page, 'Photo of Gudrun Example'))).toHaveJSProperty(
      'naturalWidth',
      256,
    );
    await expect(
      closeUp(page.getByRole('heading', { level: 1, name: 'Gudrun Example' })),
    ).toBeVisible();
  });
  await test.step('Her line and her skills', async () => {
    const card = page.getByRole('main');
    await expect(closeUp(card.getByText('Here to make events people remember.'))).toBeVisible();
    // Her skills stand as tags, one each, since story 2.5.
    for (const skill of ['Events', 'Writing']) {
      await expect(closeUp(card.getByText(skill, { exact: true }))).toBeVisible();
    }
  });
  // The end of her card, from her last skills down: where her email would stand.
  await test.step('No email at the end of her card', async () => {
    const card = page.getByRole('main');
    await expect(closeUp(card.getByText('Wants to build'))).toBeVisible();
    await expect(closeUp(card.getByText('Fundraising'))).toBeVisible();
    // The list is the end of her card since story 2.7, which gave its "Back to home" to the
    // rail: under her last skills, where her email would stand, the card ends.
    await expect(closeUp(card.locator('dl'))).toBeVisible();
    await expect(card).not.toContainText(gamma.lead);
    await expectNoAccessibilityViolations(page);
  });
  await test.step('Gudrun chooses to show her email to the members of Gamma', async () => {
    await signInAgain(page, gamma.lead);
    await page.goto(`/${gamma.slug}/profile`);
    await field(page, 'Who sees your email').selectOption('members');
    await page.clock.install();
    await toastsStay(page);
    await save(page).click();
    await expect(closeUp(page.getByText('Profile saved.'))).toBeVisible();
  });
  await test.step('Mads opens her page again: now her email is there', async () => {
    await signInAgain(page, mads);
    await page.goto(herPage);
    await expect(closeUp(page.getByRole('main').getByText(gamma.lead))).toBeVisible();
  });
  await test.step('Nobody at this address: the card a stranger gets', async () => {
    await page.goto(`/${gamma.slug}/people/${crypto.randomUUID()}`);
    await expect(
      closeUp(page.getByRole('heading', { name: 'There is nobody here' })),
    ).toBeVisible();
  });
  await test.step('A lead of Beta at the same address finds nobody', async () => {
    await as('beta.lead');
    await page.goto(herPage);
    await expect(
      closeUp(page.getByRole('heading', { name: 'There is nobody here' })),
    ).toBeVisible();
    await expect(page.getByText('Gudrun Example')).toHaveCount(0);
  });
});

/** Whatever of `inside` stands outside `around`, sideways: nothing when it is held in. */
async function sidewaysOut(around: Locator, inside: Locator) {
  const [outer, inner] = [await around.boundingBox(), await inside.boundingBox()];
  const [left, right] = [(outer?.x ?? 0) - (inner?.x ?? 0), (inner?.x ?? 0) + (inner?.width ?? 0)];
  return Math.max(0, left, right - (outer?.x ?? 0) - (outer?.width ?? 0));
}

test('Your profile at 320, 390 and 1440 wide: every button inside the form', async ({ page }) => {
  const gamma = await chapterWithItsLead(page);
  await named(page, gamma, profileOf('Gudrun Example'));
  await page.goto(`/${gamma.slug}/profile`);
  const form = page.getByRole('form', { name: 'Your profile' });
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const button of await form.getByRole('button').all()) {
      expect(await sidewaysOut(form, button), `${await button.innerText()} at ${width}`).toBe(0);
    }
    expect(await misfits(page), `at ${width}`).toEqual([]);
    // The time zone chosen reads whole in its menu, beside the menu's arrow.
    const zone = field(page, 'Time zone');
    expect(await room(zone), `the time zone at ${width}`).toBeGreaterThanOrEqual(0);
  }
});

/** How much room a menu's chosen words leave beside its arrow: below zero, they are cut. */
const room = (menu: Locator) =>
  menu.evaluate((select: HTMLSelectElement) => {
    const style = getComputedStyle(select);
    const measure = document.createElement('canvas').getContext('2d');
    if (!measure) return -1;
    measure.font = style.font;
    const words = measure.measureText(select.selectedOptions[0]?.text ?? '').width;
    const arrow = 24;
    const inner =
      select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return inner - arrow - words;
  });

test('The name step opens at its top on a phone of 320 by 568, with the keyboard on Name', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  // An address of 60 letters before the mark: the sentence that says it takes four lines.
  await chapterWithItsLead(page, 'bartholomew.maximilian.exampleton.of.the.biochemistry.lab');
  await expect(field(page, 'Name')).toBeFocused();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page.getByRole('heading', { name: 'Welcome to Gamma' })).toBeInViewport({
    ratio: 1,
  });
});

test('A photo added keeps its place, and its two buttons theirs, at 320, 390 and 1440 wide', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  await named(page, gamma, profileOf('Gudrun Example'));
  const photoButton = page.getByRole('button', { name: /^(Add a photo|Change photo)$/ });
  // Where each stands: the button's words change, and so may its width, never its place.
  const placesOf = async () =>
    (await Promise.all([photoButton, field(page, 'Name')].map((thing) => thing.boundingBox()))).map(
      (box) => ({ x: box?.x, y: box?.y }),
    );
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [1440, 900],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.request.delete(`/api/c/${gamma.slug}/me/photo`, { headers: ownPage() });
    await page.goto(`/${gamma.slug}/profile`);
    await expect(photoButton).toHaveText('Add a photo');
    const before = await placesOf();
    await page.getByLabel('Add a photo').setInputFiles({
      name: 'shapes.png',
      mimeType: 'image/png',
      buffer: await shapes(page),
    });
    await expect(page.getByRole('button', { name: 'Remove photo' })).toBeVisible();
    expect(await placesOf(), `at ${width}`).toEqual(before);
    // The photo and its first button share a top line; the room kept for Remove photo is below.
    const [photo, button] = [
      await photoOf(page, 'Your photo').boundingBox(),
      await photoButton.boundingBox(),
    ];
    expect(photo?.y, `at ${width}`).toBe(button?.y);
    const remove = await page.getByRole('button', { name: 'Remove photo' }).boundingBox();
    expect((remove?.y ?? 0) + (remove?.height ?? 0), `at ${width}`).toBeLessThan(before[1]?.y ?? 0);
  }
});

test('After the name step, whichever screen it stood before takes the keyboard on its title', async ({
  page,
}) => {
  const gamma = await chapterWithItsLead(page);
  await named(page, gamma, profileOf('Gudrun Example'));
  const lead = meSchema.parse(await (await page.request.get(`/api/c/${gamma.slug}/me`)).json());
  const screens = [
    ['invitations', 'This page is for leads'],
    ['profile', 'Your profile'],
    [`people/${lead.member.id}`, 'Gudrun Example'],
  ] as const;
  const people = screens.map((_, at) => gamma.person(`new${at}`));
  const invited = await page.request.post(`/api/c/${gamma.slug}/invitations`, {
    headers: ownPage(),
    data: { people: people.map((email) => ({ email, role: 'member' })) },
  });
  expect(invited.status()).toBe(201);
  for (const [at, [screen, title]] of screens.entries()) {
    await openTheirLink(page, people[at] ?? '');
    await expect(page.getByRole('heading', { name: 'Welcome to Gamma' })).toBeVisible();
    await page.goto(`/${gamma.slug}/${screen}`);
    await field(page, 'Name').fill(`New Example ${at}`);
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 1, name: title }), screen).toBeFocused();
  }
});

// The longest name a profile takes, at 60 letters, in words that break only where a name does.
const longestName = 'Maximiliane Alexandra Konstantinopoulou-Wolfeschlegelsteiner';

/**
 * Asks to connect as the signed-in member, for Claude and for an app on this device, and holds
 * the consent screen at 320 by 568 to its promise: the sentence that names them at its own size,
 * breaking inside the card; both answers whole, inside the window, without scrolling either way.
 */
async function bothAnswersFit(page: Page, signedInAs: string) {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const redirectUri of [claudeCallback, undefined]) {
    const consent = await connectorClient(
      'Claude',
      redirectUri ? { redirectUri } : {},
    ).askToConnect();
    await page.goto(consent.href);
    await expect(page.getByText(`You are signed in as ${signedInAs}`)).toHaveCSS(
      'font-size',
      '17px',
    );
    expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);
    for (const answer of ['Allow access', 'Don’t allow']) {
      const button = page.getByRole('button', { name: answer });
      await expect(button, `${answer}, ${redirectUri ?? 'this device'}`).toBeInViewport({
        ratio: 1,
      });
      const box = await button.boundingBox();
      expect(box?.height).toBe(52);
      expect((box?.y ?? 0) + (box?.height ?? 0) + 4).toBeLessThanOrEqual(568);
    }
    expect(await misfits(page), redirectUri ?? 'this device').toEqual([]);
  }
}

test('The consent screen keeps both answers on a phone of 320 by 568 for the longest name', async ({
  page,
}) => {
  expect(longestName).toHaveLength(profileLimits.name);
  const gamma = await chapterWithItsLead(page);
  await named(page, gamma, profileOf(longestName));
  await bothAnswersFit(page, `${longestName}, a lead of Gamma.`);
});

test('The consent screen breaks a one-word name of 59 letters, and a long address, inside its card', async ({
  page,
}) => {
  const oneWord = 'Maximilianealexandrakonstantinopouloswolfeschlegelsteinerin';
  expect(oneWord).toHaveLength(59);
  const gamma = await chapterWithItsLead(page);
  await named(page, gamma, profileOf(oneWord));
  await bothAnswersFit(page, `${oneWord}, a lead of Gamma.`);

  // Before a name is saved, a member goes by their own address on this screen.
  const sigma = await chapterWithItsLead(page, 'bartholomew.maximilian.exampleton.biochem');
  await bothAnswersFit(page, `${sigma.lead}, a lead of Gamma.`);
});
