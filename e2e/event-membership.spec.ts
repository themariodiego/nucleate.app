import { awaitingNameSchema, dateIn, outboxSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { test } from './support/evidence';
import { gammaWith, names, ownPage } from './support/gamma';
import { misfits } from './support/measure';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { wrapWorkshop } from './support/wrap-workshop';

test('a lead can revoke a redeemed invitation while the new member is naming their profile @phone', async ({
  page,
  browser,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const email = 'bartholomew.sample.' + gamma.slug + '@biochemistry.university.test';
  await gamma.send('POST', gamma.at + '/invitations', { people: [{ email, role: 'member' }] }, 201);
  const viewport = page.viewportSize();
  const waiting = await browser.newContext({ viewport });
  try {
    const newMember = await waiting.newPage();
    const letters = await page.request.get('/api/demo/outbox?to=' + email, {
      headers: { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') },
    });
    const link = outboxSchema.parse(await letters.json())[0]?.link;
    if (!link) throw new Error('The demo invitation did not arrive.');
    let release!: () => void;
    const wait = new Promise<void>((done) => {
      release = done;
    });
    await newMember.route('**/profile/profile-screens.tsx*', async (route) => {
      await wait;
      await route.continue();
    });
    await newMember.goto(link);
    await newMember.getByRole('button', { name: 'Accept invitation', exact: true }).click();
    await expect(newMember).toHaveURL('/' + gamma.slug + '/home');
    const heading = newMember.getByRole('heading', { name: 'Welcome to Gamma' });
    async function expectCardToFit(state: 'loading' | 'ready') {
      for (const width of [320, 390, 1440]) {
        await newMember.setViewportSize({ width, height: 844 });
        expect(await misfits(newMember), `Welcome ${state} at ${width}`).toEqual([]);
      }
      if (viewport) await newMember.setViewportSize(viewport);
    }
    try {
      await expect(newMember.locator('main[aria-busy="true"]').getByRole('status')).toHaveText(
        'Loading',
      );
      await expect(heading).toBeVisible();
      await expectCardToFit('loading');
    } finally {
      release();
    }
    await expect(newMember.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused();
    await expectCardToFit('ready');
    await expect(heading).toBeVisible();
    await page.goto('/' + gamma.slug + '/people');
    const address = page.getByText(email, { exact: true });
    const list = page.getByRole('heading', { name: 'Awaiting a name' }).locator('..').locator('..');
    const registration = list.getByText(/^Registration [a-f0-9-]+$/i);
    await expect(registration).toBeVisible();
    await expect(address).toHaveCount(0);
    const label = await registration.innerText();
    await list.getByRole('button', { name: 'Remove ' + label }).press('Enter');
    const confirm = list.getByRole('button', { name: 'Confirm removal' });
    await expect(confirm).toBeFocused();
    await returnToMemberTab(page, {
      url: gamma.at + '/people?awaitingName=1',
      covered: () => expect(registration).toHaveCount(0),
    });
    await expect(confirm).toBeFocused();
    await returnToMemberTab(page, {
      url: gamma.at + '/people?awaitingName=1',
      covered: () => expect(registration).toHaveCount(0),
      switchAccount: () => gamma.signInAs('carl'),
    });
    await expect(page.getByRole('link', { name: 'Reload page' })).toBeFocused();
    await gamma.signInAs('greta');
    await page.reload();
    await list.getByRole('button', { name: 'Remove ' + label }).press('Enter');
    const target = gamma.at + '/people/*';
    await page.route(target, (route) =>
      route.request().method() === 'PATCH' ? route.fulfill({ status: 503 }) : route.fallback(),
    );
    await confirm.press('Enter');
    await expect(list.getByRole('alert')).toContainText(/remove/);
    const retry = list.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeFocused();
    await page.unroute(target);
    await retry.press('Enter');
    await expect(page.getByText('Membership removed.')).toBeVisible();
    await expect(page.getByRole('searchbox', { name: 'Search by name or skill' })).toBeFocused();
    await expect(address).toHaveCount(0);
    await newMember.reload();
    await expect(newMember.getByRole('heading', { name: 'Welcome to Gamma' })).toHaveCount(0);
    expect((await newMember.request.get(gamma.at + '/me')).status()).toBe(404);
  } finally {
    await waiting.close();
  }
});

test('the open crew roster follows the chapter date after a lead changes time zone @phone', async ({
  page,
  browser,
}) => {
  const chapter = await wrapWorkshop(page, 'day');
  await chapter.fixture('?phase=later');
  await chapter.signInAs('greta');
  const read = await chapter.send('GET', chapter.url.replace('/crew', ''));
  const { startsAt } = (await read.json()) as { startsAt: string };
  const starts = new Date(startsAt),
    now = new Date();
  const zones = [
    'UTC',
    'America/Los_Angeles',
    'Pacific/Honolulu',
    'Asia/Tokyo',
    'Europe/Copenhagen',
    'Australia/Perth',
    'Asia/Kolkata',
    'America/Sao_Paulo',
  ];
  const same = zones.find((zone) => dateIn(now, zone) === dateIn(starts, zone));
  const next = zones.find((zone) => dateIn(now, zone) < dateIn(starts, zone));
  expect(same).toBeTruthy();
  expect(next).toBeTruthy();
  const lead = await browser.newContext({ storageState: await page.context().storageState() });
  try {
    const setZone = async (timeZone: string | undefined) => {
      const reply = await lead.request.patch(chapter.at + '/settings', {
        headers: ownPage(),
        data: { timeZone },
      });
      expect(reply.ok()).toBe(true);
    };
    await setZone(same);
    await chapter.visit('carl');
    const row = page.getByRole('checkbox', { name: names.greta });
    await row.focus();
    const updated = await holdMemberResponse(page, chapter.url, 'GET');
    try {
      await setZone(next);
      await updated.held;
      await expect(row).toHaveCount(0);
    } finally {
      await updated.remove();
    }
    await expect(page.getByText('Check-in isn’t available right now.')).toBeFocused();
    await setZone(same);
    await expect(row).toBeVisible();
  } finally {
    await lead.close();
  }
});

test('the owner reads recorded reservations in the past tense once signups close @phone', async ({
  page,
}) => {
  const chapter = await gammaWith(page);
  const seed = { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') };
  const fixture = '/api/demo/c/' + chapter.slug + '/sample-event';
  for (const [phase, heading, empty] of [
    ['', 'Who’s coming', 'Nobody has signed up yet.'],
    ['?phase=ended', 'Who signed up', 'Nobody signed up.'],
  ] as const) {
    expect((await page.request.post(fixture + phase, { headers: seed })).status()).toBe(201);
    await page.goto('/' + chapter.slug + '/events/sample-workshop');
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.getByText(empty, { exact: true })).toBeVisible();
  }
});

test('a lead can retry the unfinished list and returns to Search if a registration is gone @phone', async ({
  page,
  browser,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const email = 'waiting.' + gamma.slug + '@nucleate.test';
  await gamma.send('POST', gamma.at + '/invitations', { people: [{ email, role: 'member' }] }, 201);
  const { SEED_TOKEN } = readSettings();
  const inbox = await page.request.get('/api/demo/outbox?to=' + email, {
    headers: { Authorization: 'Bearer ' + (SEED_TOKEN ?? '') },
  });
  const link = outboxSchema.parse(await inbox.json())[0]?.link;
  if (!link) throw new Error('The synthetic invitation did not arrive.');
  const context = await browser.newContext();
  try {
    const arrival = await context.newPage();
    await arrival.goto(link);
    await arrival.getByRole('button', { name: 'Accept invitation', exact: true }).click();
    await expect(arrival.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused();
    const listUrl = gamma.at + '/people?awaitingName=1';
    await page.route(listUrl, (route) => route.fulfill({ status: 503 }));
    await page.goto('/' + gamma.slug + '/people');
    const error = page.getByText('The list of members awaiting a name could not be loaded.');
    await expect(error).toBeVisible();
    await expect(page.getByText(names.carl, { exact: true })).toBeVisible();
    await page.unroute(listUrl);
    const loaded = page.waitForResponse((r) => r.url().endsWith(listUrl) && r.ok());
    await error.locator('..').getByRole('button', { name: 'Try again' }).press('Enter');
    const list = awaitingNameSchema.parse(await (await loaded).json());
    const row = list.members[0];
    if (!row) throw new Error('The redeemed registration is missing.');
    await page.getByRole('button', { name: 'Remove Registration ' + row.reference }).press('Enter');
    const confirm = page.getByRole('button', { name: 'Confirm removal' });
    await expect(confirm).toBeFocused();
    await returnToMemberTab(page, {
      url: listUrl,
      covered: () => expect(confirm).toHaveCount(0),
      switchAccount: async (other) => {
        const reply = await other.request.patch(gamma.at + '/people/' + row.id, {
          headers: ownPage(),
          data: {
            status: 'removed',
            awaitingName: true,
            reference: row.reference,
            expectedMember: list.memberId,
          },
        });
        expect(reply.status()).toBe(200);
      },
    });
    await expect(page.getByRole('searchbox', { name: 'Search by name or skill' })).toBeFocused();
    await expect(page.getByText('Registration ' + row.reference, { exact: true })).toHaveCount(0);
  } finally {
    await context.close();
  }
});
