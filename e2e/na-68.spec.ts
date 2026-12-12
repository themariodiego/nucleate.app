import { randomUUID } from 'node:crypto';
import { addDays, dayOfDate, teamsSchema } from '@nucleate/shared';
import { expect, type Locator, type Page } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, caption, closeUp } from './support/evidence';
import { stopClock, title } from './support/focus';
import { gammaWith } from './support/gamma';
import { misfits } from './support/measure';

// Story 10.5, "Keep promises to partners": committed partner tier/support/promises/renewal,
// next steps with dates (overdue listed first + owner notified), 60-day renewal reminder,
// and contact log with dates.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const { SEED_TOKEN } = readSettings();
const narrowest = { width: 320, height: 568 };
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };
const petraName = 'Petra Example';

/** Gamma with Greta (lead), Carl (coordinator, off Partnerships), Nora (member, off Partnerships) and Petra (member on Partnerships). */
async function partnersChapter(page: Page) {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });
  const ids = await gamma.joined(petraName);
  const petraId = ids[petraName] ?? '';
  const created = await gamma.send('POST', `${gamma.at}/teams`, {
    name: 'Partnerships',
    purpose: 'Finds sponsors and partners, and keeps them close.',
  });
  const teams = teamsSchema.parse(await created.json()).teams;
  const partnerships = teams.find((team) => team.name === 'Partnerships');
  if (!partnerships) throw new Error('Expected Partnerships team');
  await gamma.send('POST', `${gamma.at}/teams/${partnerships.id}/members`, {
    members: [petraId],
  });
  return { gamma, petraId };
}

const test = base.extend<{
  chapter: Awaited<ReturnType<typeof partnersChapter>>;
}>({
  chapter: [async ({ page }, use) => use(await partnersChapter(page)), { timeout: 60_000 }],
});

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });
const field = (scope: Page | Locator, name: string) => scope.getByLabel(name, { exact: true });
const partnerList = (page: Page) => page.getByRole('list', { name: 'Partners', exact: true });
const partnerItems = (page: Page) => partnerList(page).getByRole('listitem');
const partnerRow = (page: Page, org: string) =>
  partnerItems(page).filter({ has: page.getByRole('link', { name: org, exact: true }) });

async function daysPass(page: Page, gamma: Gamma, days: number) {
  const sent = await page.request.post(`/api/demo/c/${gamma.slug}/days-pass`, {
    headers: { Authorization: `Bearer ${SEED_TOKEN ?? ''}` },
    data: { days },
  });
  expect(sent.status(), `${days} days pass`).toBe(204);
}

test('AC1: For a committed partner I can record the tier, the support given in money or in kind, what we promised and the renewal date @phone', async ({
  page,
  chapter: { gamma, petraId },
}) => {
  await gamma.signInAs('greta');
  const created = await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Nordic BioLabs Example',
    ask: 'Annual chapter symposium sponsorship',
    ownerId: petraId,
    stage: 'committed',
    contacts: [
      {
        name: 'Soren Example',
        role: 'Head of Partnerships',
        email: 'soren@example.org',
        source: 'Met at Nordic Biotech Summit',
      },
    ],
  });
  const { partner, timeZone, today } = (await created.json()) as {
    partner: { id: string };
    timeZone: string;
    today: string;
  };
  const renewal = addDays(today, 180);

  await gamma.signInAs(petraName);
  await page.goto(`/${gamma.slug}/partners/${partner.id}`);
  await expect(title(page, 'Nordic BioLabs Example')).toBeVisible();

  await test.step('Petra opens the commitment details form for the committed partner', async () => {
    const trigger = button(page, 'Record commitment');
    await trigger.scrollIntoViewIfNeeded();
    await trigger.click();
    const sheet = page.getByRole('dialog', { name: 'Commitment details', exact: true });
    await expect(field(sheet, 'Tier')).toBeFocused();
    await field(sheet, 'Tier').fill('Gold');
    await field(sheet, 'Support type').selectOption('both');
    await field(sheet, 'Money support (DKK)').fill('25000');
    await field(sheet, 'In-kind support').fill('Main symposium venue for 100 people');
    await field(sheet, 'What we promised').fill('Logo on event banners and two keynote slots');
    await field(sheet, 'Renewal date').fill(renewal);
    await field(sheet, 'Renewal date').scrollIntoViewIfNeeded();
    await expect(closeUp(field(sheet, 'Renewal date'))).toHaveValue(renewal);
  });

  await test.step('Saving confirms “Commitment saved.”', async () => {
    await stopClock(page);
    await button(page.getByRole('dialog'), 'Save commitment').click();
    await expect(closeUp(page.getByText('Commitment saved.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The tier, money and in-kind support, promises and renewal date persist after reload', async () => {
    await page.reload();
    await expect(title(page, 'Nordic BioLabs Example')).toBeVisible();
    const tierLine = page.getByText('Tier: Gold', { exact: true });
    await tierLine.scrollIntoViewIfNeeded();
    await expect(closeUp(tierLine)).toBeVisible();
    await expect(page.getByText('DKK 25,000.00', { exact: true })).toBeVisible();
    await expect(
      page.getByText('Main symposium venue for 100 people', { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText('Logo on event banners and two keynote slots', { exact: true }),
    ).toBeVisible();
    const renewalLine = page.getByText(`Renewal: ${dayOfDate(renewal, timeZone)}`, { exact: true });
    await renewalLine.scrollIntoViewIfNeeded();
    await expect(closeUp(renewalLine)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });
});

test('AC2: Each partner has a next step with a date; overdue next steps are listed first and I am notified @phone', async ({
  page,
  chapter: { gamma, petraId },
}) => {
  await gamma.signInAs('greta');
  const initial = await gamma.send('GET', `${gamma.at}/partners`);
  const { today } = (await initial.json()) as { today: string };
  const upcoming = addDays(today, 10);
  const overdue = addDays(today, -2);
  await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Fjord Bio Example',
    ask: 'Workshop mentor network',
    ownerId: petraId,
    stage: 'contacted',
    nextStep: 'Send follow-up deck',
    nextStepDate: upcoming,
    contacts: [],
  });
  const second = await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Baltic MedTech Example',
    ask: 'Lab tour for fellows',
    ownerId: petraId,
    stage: 'in_conversation',
    contacts: [],
  });
  const { partner: baltic } = (await second.json()) as { partner: { id: string } };

  await gamma.signInAs(petraName);
  await page.goto(`/${gamma.slug}/partners/${baltic.id}`);
  await expect(title(page, 'Baltic MedTech Example')).toBeVisible();

  await test.step('Petra sets an overdue next step with its date on Baltic MedTech Example', async () => {
    await button(page, 'Set next step').click();
    const sheet = page.getByRole('dialog', { name: 'Next step', exact: true });
    await expect(field(sheet, 'Next step')).toBeFocused();
    await field(sheet, 'Next step').fill('Confirm workshop speaker');
    await field(sheet, 'Next step date').fill(overdue);
    await stopClock(page);
    await button(sheet, 'Save next step').click();
    await expect(closeUp(page.getByText('Next step saved.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('On Partners, the overdue next step is listed first with an overdue notice', async () => {
    await page.goto(`/${gamma.slug}/partners`);
    await expect(title(page, 'Partners')).toBeVisible();
    const firstRow = partnerItems(page).first();
    await firstRow.scrollIntoViewIfNeeded();
    await expect(
      firstRow.getByRole('link', { name: 'Baltic MedTech Example', exact: true }),
    ).toBeVisible();
    const overdueNotice = firstRow.getByText(/Overdue/);
    await overdueNotice.scrollIntoViewIfNeeded();
    await expect(closeUp(overdueNotice)).toBeVisible();
    await expect(partnerRow(page, 'Fjord Bio Example')).toContainText('Send follow-up deck');
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Petra is notified about the overdue next step', async () => {
    await page.goto(`/${gamma.slug}/notifications`);
    await expect(title(page, 'Notifications')).toBeVisible();
    const noticeLink = page.getByRole('link', {
      name: /Overdue next step for “Baltic MedTech Example”/,
    });
    await noticeLink.scrollIntoViewIfNeeded();
    await expect(closeUp(noticeLink)).toBeVisible();
  });

  await test.step('Opening the notification goes to Baltic MedTech Example', async () => {
    await page
      .getByRole('link', { name: /Overdue next step for “Baltic MedTech Example”/ })
      .click();
    await expect(title(page, 'Baltic MedTech Example')).toBeVisible();
    const stepNotice = page.getByText(/Overdue · due/);
    await stepNotice.scrollIntoViewIfNeeded();
    await expect(closeUp(stepNotice)).toBeVisible();
  });
});

test('AC3: I am reminded 60 days before a renewal date @phone', async ({
  page,
  chapter: { gamma, petraId },
}) => {
  await gamma.signInAs('greta');
  const created = await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Scandi Diagnostics Example',
    ask: 'Annual chapter grant',
    ownerId: petraId,
    stage: 'committed',
    contacts: [],
  });
  const { partner, today, timeZone } = (await created.json()) as {
    partner: { id: string };
    today: string;
    timeZone: string;
  };
  const renewal61 = addDays(today, 61);
  const patched = await gamma.send('PATCH', `${gamma.at}/partners/${partner.id}`, {
    tier: 'Silver',
    supportKind: 'money',
    supportAmountMinor: 1500000,
    supportCurrency: 'DKK',
    supportInKind: '',
    promises: 'Quarterly sponsor update',
    renewalDate: renewal61,
  });
  expect(patched.status()).toBe(200);

  await gamma.signInAs(petraName);

  await test.step('At 61 days before renewal, Petra has no renewal reminder yet', async () => {
    await page.goto(`/${gamma.slug}/notifications`);
    await expect(title(page, 'Notifications')).toBeVisible();
    const caughtUp = page.getByText('You’re all caught up.');
    await caughtUp.scrollIntoViewIfNeeded();
    await expect(closeUp(caughtUp)).toBeVisible();
  });

  await test.step('One day later, 60 days before renewal, Petra receives the renewal reminder', async () => {
    await daysPass(page, gamma, 1);
    await page.reload();
    await expect(title(page, 'Notifications')).toBeVisible();
    const expectedRenewal = addDays(today, 60);
    const noticeLink = page.getByRole('link', {
      name: new RegExp(
        `Renewal due ${dayOfDate(expectedRenewal, timeZone)} for “Scandi Diagnostics Example”`,
      ),
    });
    await noticeLink.scrollIntoViewIfNeeded();
    await expect(closeUp(noticeLink)).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Opening the reminder shows the upcoming renewal on the partner page', async () => {
    const expectedRenewal = addDays(today, 60);
    await page
      .getByRole('link', {
        name: new RegExp(
          `Renewal due ${dayOfDate(expectedRenewal, timeZone)} for “Scandi Diagnostics Example”`,
        ),
      })
      .click();
    await expect(title(page, 'Scandi Diagnostics Example')).toBeVisible();
    const renewalWarning = page.getByText('Renewal coming up within 60 days.', { exact: true });
    await renewalWarning.scrollIntoViewIfNeeded();
    await expect(closeUp(renewalWarning)).toBeVisible();
  });
});

test('AC4: I can log each contact we had, with its date @phone', async ({
  page,
  chapter: { gamma, petraId },
}) => {
  await gamma.signInAs('greta');
  const created = await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Nordic Genomics Example',
    ask: 'Mentorship and workshop sponsorship',
    ownerId: petraId,
    stage: 'in_conversation',
    contacts: [],
  });
  const { partner, today, timeZone } = (await created.json()) as {
    partner: { id: string };
    today: string;
    timeZone: string;
  };
  const earlierDate = addDays(today, -5);

  await gamma.signInAs(petraName);
  await page.goto(`/${gamma.slug}/partners/${partner.id}`);
  await expect(title(page, 'Nordic Genomics Example')).toBeVisible();

  await test.step('Petra logs an earlier contact with its date', async () => {
    const logButton = button(page, 'Log contact');
    await logButton.scrollIntoViewIfNeeded();
    await logButton.click();
    const sheet = page.getByRole('dialog', { name: 'Log contact', exact: true });
    await expect(field(sheet, 'Contact date')).toBeFocused();
    await field(sheet, 'Contact date').fill(earlierDate);
    await field(sheet, 'What happened').fill('Intro call about fall symposium sponsorship');
    await stopClock(page);
    await button(sheet, 'Save contact log').click();
    await expect(closeUp(page.getByText('Contact logged.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('She logs a newer contact on today’s date', async () => {
    const logButton = button(page, 'Log contact');
    await logButton.scrollIntoViewIfNeeded();
    await logButton.click();
    const sheet = page.getByRole('dialog', { name: 'Log contact', exact: true });
    await field(sheet, 'Contact date').fill(today);
    await field(sheet, 'What happened').fill('Sent revised sponsorship deck and timeline');
    await stopClock(page);
    await button(sheet, 'Save contact log').click();
    await expect(closeUp(page.getByText('Contact logged.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('Both logged contacts appear newest date first and persist after reload', async () => {
    await page.reload();
    await expect(title(page, 'Nordic Genomics Example')).toBeVisible();
    const logList = page.getByRole('list', { name: 'Contact log', exact: true });
    const rows = logList.getByRole('listitem');
    await expect(rows).toHaveCount(2);
    const firstEntry = rows.nth(0);
    await firstEntry.scrollIntoViewIfNeeded();
    await expect(firstEntry).toContainText(dayOfDate(today, timeZone));
    await expect(
      closeUp(firstEntry.getByText('Sent revised sponsorship deck and timeline')),
    ).toBeVisible();
    const secondEntry = rows.nth(1);
    await expect(secondEntry).toContainText(dayOfDate(earlierDate, timeZone));
    await expect(secondEntry).toContainText('Intro call about fall symposium sponsorship');
    await expectNoAccessibilityViolations(page);
  });
});

test('refuses non-partnerships access to contact logs and commitment writes and fits 320px, 390px and 1440px', async ({
  page,
  chapter: { gamma, petraId },
}) => {
  await gamma.signInAs('greta');
  const initial = await gamma.send('GET', `${gamma.at}/partners`);
  const { today } = (await initial.json()) as { today: string };
  const created = await gamma.send('POST', `${gamma.at}/partners`, {
    requestId: randomUUID(),
    name: 'Polaris Bio Example',
    ask: 'Annual venue partner',
    ownerId: petraId,
    stage: 'committed',
    nextStep: 'Confirm signage deadline',
    nextStepDate: addDays(today, -1),
    contacts: [],
  });
  const { partner } = (await created.json()) as { partner: { id: string } };
  await gamma.send('PATCH', `${gamma.at}/partners/${partner.id}`, {
    tier: 'Bronze',
    supportKind: 'in_kind',
    supportAmountMinor: null,
    supportCurrency: null,
    supportInKind: 'Catering for pitch night',
    promises: 'Newsletter feature',
    renewalDate: addDays(today, 30),
  });
  await gamma.send('POST', `${gamma.at}/partners/${partner.id}/contact-logs`, {
    requestId: randomUUID(),
    contactDate: today,
    summary: 'Confirmed catering menu',
  });

  // Non-partnerships member Nora gets 404 on contact logs and commitment writes and sees no reminders.
  await gamma.signInAs('nora');
  await gamma.send(
    'POST',
    `${gamma.at}/partners/${partner.id}/contact-logs`,
    {
      requestId: randomUUID(),
      contactDate: today,
      summary: 'Unauthorized',
    },
    404,
  );
  await gamma.send('PATCH', `${gamma.at}/partners/${partner.id}`, { tier: 'Gold' }, 404);
  await page.goto(`/${gamma.slug}/notifications`);
  await expect(title(page, 'Notifications')).toBeVisible();
  await expect(page.getByText('Polaris Bio Example')).toHaveCount(0);

  // Petra views the detail page cleanly across 320px, 390px and 1440px without horizontal overflow.
  await gamma.signInAs(petraName);
  await page.goto(`/${gamma.slug}/partners/${partner.id}`);
  await expect(title(page, 'Polaris Bio Example')).toBeVisible();
  for (const size of [narrowest, phone, desktop]) {
    await page.setViewportSize(size);
    expect(await misfits(page), `detail overflow at ${size.width}px`).toEqual([]);
  }
  await page.setViewportSize(desktop);
  await caption(
    page,
    'Partner promises, next step and contact log fit every screen size',
    'bottom',
  );
});
