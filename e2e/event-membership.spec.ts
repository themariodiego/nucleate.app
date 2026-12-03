import { dateIn, outboxSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { test } from './support/evidence';
import { gammaWith, names, ownPage } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';
import { wrapWorkshop } from './support/wrap-workshop';

test('a lead can revoke a redeemed invitation while the new member is naming their profile @phone', async ({
  page,
  browser,
}) => {
  const gamma = await gammaWith(page, { carl: 'member' });
  const email = 'arrival.' + gamma.slug + '@nucleate.test';
  await gamma.send('POST', gamma.at + '/invitations', { people: [{ email, role: 'member' }] }, 201);
  const waiting = await browser.newContext();
  try {
    const newMember = await waiting.newPage();
    const letters = await page.request.get('/api/demo/outbox?to=' + email, {
      headers: { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') },
    });
    const link = outboxSchema.parse(await letters.json())[0]?.link;
    if (!link) throw new Error('The demo invitation did not arrive.');
    await newMember.goto(link);
    await expect(newMember.getByRole('heading', { name: 'Welcome to Gamma' })).toBeVisible();
    await page.goto('/' + gamma.slug + '/people');
    const address = page.getByText(email, { exact: true });
    await expect(address).toBeVisible();
    await returnToMemberTab(page, {
      url: gamma.at + '/people?awaitingName=1',
      covered: () => expect(address).toHaveCount(0),
      switchAccount: () => gamma.signInAs('carl'),
    });
    await expect(address).toHaveCount(0);
    await gamma.signInAs('greta');
    await page.reload();
    await page.getByRole('button', { name: 'Remove ' + email }).press('Enter');
    await page.getByRole('button', { name: 'Confirm removal' }).press('Enter');
    await expect(page.getByText('Membership removed.')).toBeVisible();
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
