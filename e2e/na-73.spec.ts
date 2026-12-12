import { expect, type Locator, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { test as base, closeUp } from './support/evidence';
import { stopClock, title } from './support/focus';
import { gammaWith } from './support/gamma';
import { misfits } from './support/measure';

// Story 11.5 (NA-73), "Bring in members and past events":
// AC1: As a lead, I can upload a file of members to invite, see a preview with problems marked, and confirm.
// AC2: I can upload past events with their dates and attendance.

type Gamma = Awaited<ReturnType<typeof gammaWith>>;
const narrowest = { width: 320, height: 568 };
const desktop = { width: 1440, height: 900 };

async function importChapter(page: Page) {
  return gammaWith(page, { carl: 'coordinator', nora: 'member' });
}

const test = base.extend<{ gamma: Gamma }>({
  gamma: [async ({ page }, use) => use(await importChapter(page)), { timeout: 60_000 }],
});

const button = (scope: Page | Locator, name: string) =>
  scope.getByRole('button', { name, exact: true });

async function openImport(page: Page, gamma: Gamma) {
  await page.goto(`/${gamma.slug}/settings/import`);
  await expect(title(page, 'Import')).toBeVisible();
}

test('AC1: As a lead, I can upload a file of members to invite, see a preview with problems marked, and confirm @phone', async ({
  page,
  gamma,
}) => {
  await gamma.signInAs('greta');

  // Pre-seed one pending invitation in this chapter so the chapter-aware preview flags it too.
  await gamma.send(
    'POST',
    `${gamma.at}/invitations`,
    { people: [{ email: 'already.invited@nucleate.test', role: 'member' }] },
    201,
  );

  const membersCsv = [
    'Email,Role',
    'astrid.example@nucleate.test,coordinator',
    'emil.example@nucleate.test,member',
    'not-an-email,member',
    'freja.example@nucleate.test,director',
    'already.invited@nucleate.test,member',
  ].join('\n');

  let confirmRequests = 0;
  await page.route(`**/api/c/${gamma.slug}/imports/members`, async (route) => {
    confirmRequests++;
    await route.continue();
  });

  await test.step('Greta opens Import from Settings', async () => {
    await page.goto(`/${gamma.slug}/settings`);
    await expect(title(page, 'Settings')).toBeVisible();
    const link = page.getByRole('link', { name: 'Open import tools', exact: true });
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await expect(closeUp(title(page, 'Import'))).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Uploading a members CSV shows a preview with problems marked before confirming', async () => {
    await page.getByLabel('Members file', { exact: true }).setInputFiles({
      name: 'chapter-members.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(membersCsv, 'utf8'),
    });
    const summary = page.getByText('Ready to invite: 2 members.', { exact: true });
    const skipped = page.getByText('3 rows have problems and will be skipped.', { exact: true });
    await summary.scrollIntoViewIfNeeded();
    await expect(closeUp(summary)).toBeVisible();
    await expect(closeUp(skipped)).toBeVisible();

    const preview = page.getByRole('list', { name: 'Members preview', exact: true });
    await expect(preview).toContainText('astrid.example@nucleate.test');
    await expect(preview).toContainText('emil.example@nucleate.test');
    await expect(preview).toContainText('Problem: Invalid email address.');
    await expect(preview).toContainText('Problem: Unknown role “director”.');
    await expect(preview).toContainText('Problem: Already invited to this chapter.');

    // Nothing has been sent yet.
    expect(confirmRequests).toBe(0);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Confirming sends invitations for the ready rows', async () => {
    await stopClock(page);
    await button(page, 'Confirm invitations').click();
    await expect(closeUp(page.getByText('Invitations sent.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The invited members appear on Pending invitations', async () => {
    expect(confirmRequests).toBe(1);
    await expect(page.getByText('Invited 2 members.', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'View pending invitations', exact: true }).click();
    await expect(title(page, 'Invitations')).toBeVisible();
    const astrid = page.getByText('astrid.example@nucleate.test', { exact: true });
    await astrid.scrollIntoViewIfNeeded();
    await expect(closeUp(astrid)).toBeVisible();
    await expect(page.getByText('emil.example@nucleate.test', { exact: true })).toBeVisible();
  });

  await test.step('A non-lead cannot use the Import page', async () => {
    await gamma.signInAs('nora');
    await page.goto(`/${gamma.slug}/settings/import`);
    await expect(closeUp(title(page, 'This page is for leads'))).toBeVisible();
    const denied = await page.request.get(`/api/c/${gamma.slug}/imports`);
    expect(denied.status()).toBe(403);
  });
});

test('AC2: I can upload past events with their dates and attendance @phone', async ({
  page,
  gamma,
}) => {
  await gamma.signInAs('greta');
  await openImport(page, gamma);

  const eventsCsv = [
    'Title,Date,Attendance,Sign-ups,Location,Notes',
    'Autumn Bio Founders Mixer,2025-10-14,48,60,Copenhagen Bio Lab,Great turnout from fellows.',
    'Winter Career Panel,2026-01-22,35,45,Main Auditorium,Four alumni panellists.',
    'Future Retreat Example,2099-05-01,20,25,Conference Centre,Still in the future.',
    'Broken Attendance Meetup,2025-11-10,-5,,Room 4,Negative attendance.',
  ].join('\n');

  let importRequests = 0;
  await page.route(`**/api/c/${gamma.slug}/imports/events`, async (route) => {
    importRequests++;
    await route.continue();
  });

  await test.step('Uploading a past events CSV previews valid events and marks problems', async () => {
    await page.getByRole('tab', { name: 'Past events', exact: true }).click();
    const fileInput = page.getByLabel('Past events file', { exact: true });
    await fileInput.scrollIntoViewIfNeeded();
    await fileInput.setInputFiles({
      name: 'past-events.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(eventsCsv, 'utf8'),
    });

    const summary = page.getByText('Ready to import: 2 past events.', { exact: true });
    const skipped = page.getByText('2 rows have problems and will be skipped.', { exact: true });
    await summary.scrollIntoViewIfNeeded();
    await expect(closeUp(summary)).toBeVisible();
    await expect(closeUp(skipped)).toBeVisible();

    const preview = page.getByRole('list', { name: 'Past events preview', exact: true });
    await expect(preview).toContainText('Autumn Bio Founders Mixer');
    await expect(preview).toContainText('Tue 14 Oct 2025');
    await expect(preview).toContainText('48 attended · 60 signed up');
    await expect(preview).toContainText('Problem: Date must be today or earlier.');
    await expect(preview).toContainText('Problem: Attendance must be a whole number (0 or more).');
    expect(importRequests).toBe(0);
    await expectNoAccessibilityViolations(page);
  });

  await test.step('Confirming imports the valid past events', async () => {
    await stopClock(page);
    await button(page, 'Import past events').click();
    await expect(closeUp(page.getByText('Past events imported.', { exact: true }))).toBeVisible();
  });
  await page.clock.resume();

  await test.step('Imported past events appear on Past events with their dates and attendance', async () => {
    expect(importRequests).toBe(1);
    await expect(page.getByText('Imported 2 past events.', { exact: true })).toBeVisible();
    await page.getByRole('link', { name: 'View past events', exact: true }).click();
    await expect(title(page, 'Events')).toBeVisible();

    const pastList = page.getByRole('list', { name: 'Past events', exact: true });
    const autumnRow = pastList
      .getByRole('listitem')
      .filter({ has: page.getByRole('link', { name: 'Autumn Bio Founders Mixer', exact: true }) });
    await autumnRow.scrollIntoViewIfNeeded();
    await expect(closeUp(autumnRow.locator('time'))).toContainText('Tue 14 Oct 2025');
    await expect(closeUp(autumnRow.getByText('48 attended', { exact: true }))).toBeVisible();
    await expect(pastList).toContainText('Winter Career Panel');
    await expect(pastList).not.toContainText('Future Retreat Example');
  });

  await test.step('Event detail shows the imported date, attendance, and sign-ups', async () => {
    const pastList = page.getByRole('list', { name: 'Past events', exact: true });
    await pastList.getByRole('link', { name: 'Autumn Bio Founders Mixer', exact: true }).click();
    await expect(title(page, 'Autumn Bio Founders Mixer')).toBeVisible();
    await expect(page.locator('time').first()).toContainText('Tue 14 Oct 2025');
    await expect(
      closeUp(page.getByText('48 attended · 60 signed up', { exact: true })),
    ).toBeVisible();
    await expectNoAccessibilityViolations(page);
  });

  await test.step('The Import page fits 320px and 1440px without layout overflow', async () => {
    await openImport(page, gamma);
    await page.setViewportSize(narrowest);
    expect(await misfits(page)).toEqual([]);
    await page.setViewportSize(desktop);
    expect(await misfits(page)).toEqual([]);
  });
});
