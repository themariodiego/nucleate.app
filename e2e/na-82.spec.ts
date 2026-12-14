import { peopleSchema } from '@nucleate/shared';
import { chapterSettingsSchema } from '@nucleate/shared/settings-history';
import { expect, type Page } from '@playwright/test';
import { freshMark } from '../scripts/lib/fresh-mark.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { recorded, stopClock } from './support/focus';
import { gammaWith, names, ownPage } from './support/gamma';

// Story 12.8, "Be safe by default" (NA-82, covers NF6, NF1):
// - AC1: No way to read or change another chapter's data or another member's private data.
// - AC2: Sign-in links, invitations and the connector are rate-limited.
// - AC3: Every change of role, membership, XP correction and chapter setting is in the audit history.

const historyList = (page: Page) => page.getByRole('list', { name: 'History' });

test('AC1: no way to read or change another chapter’s data or another member’s private data @phone', async ({
  page,
}) => {
  const gammaA = await gammaWith(page, { nora: 'member', carl: 'coordinator' });
  const leadCookiesA = await page.context().cookies();
  const gammaB = await gammaWith(page, { nora: 'member' });

  // Seed private data for Nora inside chapter A.
  await page.context().clearCookies();
  await page.context().addCookies(leadCookiesA);
  await gammaA.signInAs('nora');
  await recorded(page, gammaA, {
    on: 'Nora private focus block',
    minutes: 25,
    done: 'Private focus summary.',
  });
  await gammaA.send('POST', `${gammaA.at}/goals`, {
    id: crypto.randomUUID(),
    title: 'Nora private season goal',
    note: 'Never shown to other members.',
    sharedWithLeads: false,
  });

  await test.step('Lead of chapter A cannot open chapter B', async () => {
    await gammaA.signInAs('greta');
    await page.goto(`/${gammaB.slug}/home`);
    await expect(
      closeUp(page.getByRole('heading', { level: 1, name: 'There is no chapter here for you' })),
    ).toBeVisible();
  });

  await test.step('Cross-chapter API calls return 404', async () => {
    for (const [method, path, data] of [
      ['GET', `${gammaB.at}/me`, undefined],
      ['GET', `${gammaB.at}/settings`, undefined],
      ['GET', `${gammaB.at}/people`, undefined],
      ['GET', `${gammaB.at}/export`, undefined],
      ['PATCH', `${gammaB.at}/settings`, { accent: 'blue' }],
    ] as const) {
      const res = await page.request.fetch(path, { method, headers: ownPage(), data });
      expect(res.status(), `${method} ${path}`).toBe(404);
    }
  });

  await test.step('Lead cannot read member’s private data', async () => {
    const exportRes = await gammaA.send('GET', `${gammaA.at}/export`);
    const exportText = await exportRes.text();
    expect(exportText).not.toContain('Nora private focus block');
    expect(exportText).not.toContain('Nora private season goal');
    const goalsRes = await gammaA.send('GET', `${gammaA.at}/goals`);
    expect(await goalsRes.text()).not.toContain('Nora private season goal');
  });

  await test.step('Member is refused lead-only Settings', async () => {
    await gammaA.signInAs('nora');
    const forbidden = await page.request.get(`${gammaA.at}/settings`, { headers: ownPage() });
    expect(forbidden.status()).toBe(403);
    await page.goto(`/${gammaA.slug}/settings`);
    await expect(
      closeUp(page.getByRole('heading', { level: 1, name: 'This page is for leads' })),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: sign-in links, invitations and the connector are rate-limited @phone', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const mark = freshMark();
  const uniqueEmail = `ratelimit.${mark}@nucleate.test`;
  const [h1, h2, h3] = [mark.slice(0, 4), mark.slice(4, 8), mark.slice(8, 12)];
  const isolatedIp = `2001:db8:1:${h1}:${h2}:${h3}::1`;

  await test.step('Sign-in link bursts are rate-limited', async () => {
    for (let i = 0; i < 10; i += 1) {
      const res = await page.request.post('/api/sign-in/links', {
        headers: { ...ownPage(), 'X-Forwarded-For': isolatedIp },
        data: { email: uniqueEmail },
      });
      expect(res.status(), `sign-in link try ${i + 1}`).toBe(204);
    }
    const apiBlocked = await page.request.post('/api/sign-in/links', {
      headers: { ...ownPage(), 'X-Forwarded-For': isolatedIp },
      data: { email: uniqueEmail },
    });
    expect(apiBlocked.status()).toBe(429);
    expect(Number(apiBlocked.headers()['retry-after'])).toBeGreaterThan(0);
    expect(await apiBlocked.json()).toMatchObject({ refused: 'tooManyRequests' });

    await page.context().clearCookies();
    await page.goto('/');
    await page.getByLabel('Email').fill(uniqueEmail);
    await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
    await expect(
      closeUp(page.getByText('Too many requests. Wait a few minutes and try again.')),
    ).toBeVisible();
    await caption(page, 'Sign-in link bursts are rate-limited', 'bottom');
    await expectNoAccessibilityViolations(page);
  });

  const gamma = await gammaWith(page);
  await page.goto(`/${gamma.slug}/invitations`);
  await expect(page.getByRole('heading', { level: 1, name: 'Invitations' })).toBeVisible();

  await test.step('Invitation bursts hit the rate limit', async () => {
    for (let i = 0; i < 20; i += 1) {
      const res = await page.request.post(`${gamma.at}/invitations`, {
        headers: ownPage(),
        data: { people: [{ email: `burst-${i}.${mark}@nucleate.test`, role: 'member' }] },
      });
      expect(res.status(), `invite try ${i + 1}`).toBe(201);
    }
    const inviteBlocked = await page.request.post(`${gamma.at}/invitations`, {
      headers: ownPage(),
      data: { people: [{ email: `burst-overflow.${mark}@nucleate.test`, role: 'member' }] },
    });
    expect(inviteBlocked.status()).toBe(429);
    expect(Number(inviteBlocked.headers()['retry-after'])).toBeGreaterThan(0);

    await stopClock(page);
    await page.getByLabel('Email addresses').fill(`burst-ui.${mark}@nucleate.test`);
    await page.getByRole('button', { name: 'Send invitations' }).click();
    await expect(closeUp(page.getByText('Too many requests. Try later.'))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('Connector endpoints enforce 429 limits', async () => {
    const regIp = `2001:db8:2:${h1}:${h2}:${h3}::1`;
    for (let i = 0; i < 40; i += 1) {
      const res = await page.request.post('/oauth/register', {
        headers: { 'X-Forwarded-For': regIp },
        data: {
          client_name: `Limit Client ${i}`,
          redirect_uris: ['http://localhost:8787/callback'],
        },
      });
      expect(res.status(), `oauth register ${i + 1}`).toBe(201);
    }
    const regBlocked = await page.request.post('/oauth/register', {
      headers: { 'X-Forwarded-For': regIp },
      data: {
        client_name: 'Limit Client Overflow',
        redirect_uris: ['http://localhost:8787/callback'],
      },
    });
    expect(regBlocked.status()).toBe(429);
    expect(Number(regBlocked.headers()['retry-after'])).toBeGreaterThan(0);
    expect(await regBlocked.json()).toMatchObject({ error: 'too_many_requests' });

    const tokIp = `2001:db8:3:${h1}:${h2}:${h3}::1`;
    for (let i = 0; i < 60; i += 1) {
      const res = await page.request.post('/oauth/token', {
        headers: { 'X-Forwarded-For': tokIp },
        form: { grant_type: 'authorization_code', code: 'none', client_id: 'none' },
      });
      expect(res.status(), `oauth token ${i + 1}`).not.toBe(429);
    }
    const tokBlocked = await page.request.post('/oauth/token', {
      headers: { 'X-Forwarded-For': tokIp },
      form: { grant_type: 'authorization_code', code: 'none', client_id: 'none' },
    });
    expect(tokBlocked.status()).toBe(429);
    expect(Number(tokBlocked.headers()['retry-after'])).toBeGreaterThan(0);

    const mcpIp = `2001:db8:4:${h1}:${h2}:${h3}::1`;
    for (let i = 0; i < 120; i += 1) {
      const res = await page.request.post('/mcp', {
        headers: { 'X-Forwarded-For': mcpIp },
        data: { jsonrpc: '2.0', id: i, method: 'tools/list' },
      });
      expect(res.status(), `mcp ${i + 1}`).not.toBe(429);
    }
    const mcpBlocked = await page.request.post('/mcp', {
      headers: { 'X-Forwarded-For': mcpIp },
      data: { jsonrpc: '2.0', id: 999, method: 'tools/list' },
    });
    expect(mcpBlocked.status()).toBe(429);
    expect(Number(mcpBlocked.headers()['retry-after'])).toBeGreaterThan(0);
  });
});

test('AC3: every change of role, membership, XP correction and setting is in the audit history @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member', carl: 'member' });
  const people = peopleSchema.parse(await (await gamma.send('GET', `${gamma.at}/people`)).json());
  const noraId = people.people.find((person) => person.name === names.nora)?.id ?? '';
  const carlId = people.people.find((person) => person.name === names.carl)?.id ?? '';
  expect(noraId).toBeTruthy();
  expect(carlId).toBeTruthy();

  const secretEmail = `private-invitee.${gamma.slug}@nucleate.test`;

  // Send and then cancel an invitation (must appear without the invited email address per A30).
  const invitedRes = await gamma.send(
    'POST',
    `${gamma.at}/invitations`,
    { people: [{ email: secretEmail, role: 'member' }] },
    201,
  );
  const invitedJson = (await invitedRes.json()) as {
    invitations: { id: string; email: string }[];
  };
  const invId = invitedJson.invitations.find((row) => row.email === secretEmail)?.id ?? '';
  expect(invId).toBeTruthy();
  await gamma.send('DELETE', `${gamma.at}/invitations/${invId}`, undefined, 204);

  // Role change, pause, resume, XP correction, member removal, and chapter setting change.
  await gamma.send('PATCH', `${gamma.at}/people/${noraId}`, { role: 'coordinator' });
  await gamma.send('PATCH', `${gamma.at}/people/${noraId}`, { status: 'paused' });
  await gamma.send('PATCH', `${gamma.at}/people/${noraId}`, { status: 'active' });
  await gamma.send('PUT', `${gamma.at}/people/${noraId}/xp-corrections/${crypto.randomUUID()}`, {
    xp: 15,
    reason: 'Helped run orientation.',
  });
  await gamma.send('PATCH', `${gamma.at}/people/${carlId}`, { status: 'removed' });
  await gamma.send('PATCH', `${gamma.at}/settings`, { accent: 'purple' });

  const entries = historyList(page).getByRole('listitem');

  await test.step('Setting change appears in History', async () => {
    await page.goto(`/${gamma.slug}/settings`);
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    const settingRow = entries.filter({
      hasText: 'Greta Example changed the accent from “Green” to “Purple”.',
    });
    await settingRow.scrollIntoViewIfNeeded();
    await expect(closeUp(settingRow)).toBeVisible();
  });

  await test.step('Member removal appears in History', async () => {
    const removedRow = entries.filter({
      hasText: 'Greta Example removed Carl Example from the chapter.',
    });
    await removedRow.scrollIntoViewIfNeeded();
    await expect(closeUp(removedRow)).toBeVisible();
  });

  await test.step('XP correction appears with its reason', async () => {
    const xpRow = entries.filter({
      hasText: 'Greta Example added 15 XP to Nora Example: “Helped run orientation.”.',
    });
    await xpRow.scrollIntoViewIfNeeded();
    await expect(closeUp(xpRow)).toBeVisible();
  });

  await test.step('Membership resume appears in History', async () => {
    const resumedRow = entries.filter({
      hasText: 'Greta Example resumed Nora Example’s membership.',
    });
    await resumedRow.scrollIntoViewIfNeeded();
    await expect(closeUp(resumedRow)).toBeVisible();
  });

  await test.step('Membership pause appears in History', async () => {
    const pausedRow = entries.filter({
      hasText: 'Greta Example paused Nora Example’s membership.',
    });
    await pausedRow.scrollIntoViewIfNeeded();
    await expect(closeUp(pausedRow)).toBeVisible();
  });

  await test.step('Role change appears in History', async () => {
    const roleRow = entries.filter({
      hasText: 'Greta Example changed Nora Example’s role from member to coordinator.',
    });
    await roleRow.scrollIntoViewIfNeeded();
    await expect(closeUp(roleRow)).toBeVisible();
  });

  await test.step('Cancelled invitation omits email address', async () => {
    const cancelledRow = entries.filter({
      hasText: 'Greta Example cancelled an invitation for a member.',
    });
    await cancelledRow.scrollIntoViewIfNeeded();
    await expect(closeUp(cancelledRow)).toBeVisible();
  });

  await test.step('Sent invitation omits email address', async () => {
    const sentRow = entries
      .filter({ hasText: 'Greta Example invited one person as a member.' })
      .first();
    await sentRow.scrollIntoViewIfNeeded();
    await expect(closeUp(sentRow)).toBeVisible();

    // Answer A30: zero invited email addresses in DOM or API response.
    await expect(page.locator('body')).not.toContainText(secretEmail);
    const settingsRes = await gamma.send('GET', `${gamma.at}/settings`);
    const rawSettings = await settingsRes.text();
    expect(rawSettings).not.toContain(secretEmail);
    chapterSettingsSchema.parse(JSON.parse(rawSettings));
    await expectNoAccessibilityViolations(page);
  });
});
