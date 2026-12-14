import { readFile } from 'node:fs/promises';
import {
  chapterContentExportSchema,
  formerMemberName,
  memberDataExportSchema,
} from '@nucleate/shared/privacy-data';
import { expect, type Page } from '@playwright/test';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { caption, closeUp, test } from './support/evidence';
import { recorded, stopClock } from './support/focus';
import { gammaWith, names } from './support/gamma';
import { misfits } from './support/measure';

// Story 12.4, "Take my data with me or delete it" (NA-78, covers R28, NF2):
// - AC1: A member can download everything the app holds about them.
// - AC2: A member can delete their account; their name is removed from past items, which stay as Former member.
// - AC3: A lead can export the chapter's shared content without leaking private member data.
// - AC4: A plain-English privacy page says what is stored, where and for how long.

const narrowest = { width: 320, height: 568 };
const phone = { width: 390, height: 844 };
const desktop = { width: 1440, height: 900 };

async function openProfile(page: Page, slug: string) {
  await page.goto(`/${slug}/profile`);
  await expect(page.getByRole('heading', { level: 1, name: 'Your profile' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 2, name: 'Your data' })).toBeVisible();
}

async function openSettings(page: Page, slug: string) {
  await page.goto(`/${slug}/settings`);
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await expect(
    page.getByRole('heading', { level: 2, name: 'Export chapter content' }),
  ).toBeVisible();
}

test('AC1: I can download everything the app holds about me @phone', async ({ page }) => {
  const gamma = await gammaWith(page, { carl: 'coordinator', nora: 'member' });

  // Carl records private data that must NEVER appear in Nora's download.
  await gamma.signInAs('carl');
  await recorded(page, gamma, {
    on: 'Carl private focus check',
    minutes: 25,
    done: 'Carl private focus summary.',
  });
  await gamma.send('POST', `${gamma.at}/goals`, {
    id: crypto.randomUUID(),
    title: 'Carl private goal check',
    note: 'Only for Carl',
    sharedWithLeads: false,
  });

  // Nora records her own focus session, weekly goal, season goal, and feedback.
  await gamma.signInAs('nora');
  await recorded(page, gamma, {
    on: 'Nora literature review',
    minutes: 25,
    done: 'Summarised biotech papers.',
  });
  await gamma.send('PUT', `${gamma.at}/sessions/goal`, { hours: 7 });
  await gamma.send('POST', `${gamma.at}/goals`, {
    id: crypto.randomUUID(),
    title: 'Run spring seminar',
    note: 'Coordinate speakers and room',
    sharedWithLeads: false,
  });
  await gamma.send('POST', `${gamma.at}/feedback`, {
    clientId: crypto.randomUUID(),
    kind: 'idea',
    body: 'Export works smoothly.',
    page: `/${gamma.slug}/profile`,
    appVersion: '0.1.0',
    shareNameWithMaintainers: false,
  });

  await test.step('Nora opens Your profile and sees the Your data section', async () => {
    await openProfile(page, gamma.slug);
    const heading = page.getByRole('heading', { level: 2, name: 'Your data' });
    await heading.scrollIntoViewIfNeeded();
    await expect(closeUp(heading)).toBeVisible();
  });

  let rawJson = '';
  await test.step('Nora downloads everything the app holds about her as JSON', async () => {
    await stopClock(page);
    const downloadButton = page.getByRole('button', { name: 'Download my data' });
    await downloadButton.scrollIntoViewIfNeeded();
    const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
    expect(download.suggestedFilename()).toBe(`nucleate-${gamma.slug}-my-data.json`);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    rawJson = await readFile(filePath, 'utf8');
    await expect(
      closeUp(page.getByText('Your data was downloaded.', { exact: true })),
    ).toBeVisible();
  });
  await page.clock.resume();

  await test.step('The downloaded file holds Nora’s own records and none of Carl’s private data', () => {
    const parsed = memberDataExportSchema.parse(JSON.parse(rawJson));
    expect(parsed.chapter.slug).toBe(gamma.slug);
    expect(parsed.profile.name).toBe(names.nora);
    expect(parsed.focusSessions.map((session) => session.label)).toContain(
      'Nora literature review',
    );
    expect(parsed.weeklyFocusGoalHours).toBe(7);
    expect(parsed.seasonGoals.map((goal) => goal.title)).toContain('Run spring seminar');
    expect(parsed.feedback.map((item) => item.body)).toContain('Export works smoothly.');

    expect(rawJson).not.toContain('Carl private focus check');
    expect(rawJson).not.toContain('Carl private goal check');
  });
});

test('AC2: I can delete my account; my name is removed from past items, which stay as former member @phone', async ({
  page,
}) => {
  const gamma = await gammaWith(page, { nora: 'member' });

  // Greta creates a task, Nora claims, comments, and submits it, and Greta approves it.
  const created = await gamma.send(
    'POST',
    `${gamma.at}/tasks`,
    {
      title: 'Confirm auditorium audio',
      why: 'Speakers need working microphones.',
      done: 'Sound check completed.',
      size: 'small',
      state: 'open',
      teamId: null,
      due: null,
      playbookId: null,
    },
    201,
  );
  const { id: taskId } = (await created.json()) as { id: string };

  await gamma.signInAs('nora');
  await gamma.send('POST', `${gamma.at}/tasks/${taskId}/claim`, {});
  await gamma.send(
    'POST',
    `${gamma.at}/tasks/${taskId}/comments`,
    { body: 'Tested microphones in room B.' },
    201,
  );
  await gamma.send('POST', `${gamma.at}/tasks/${taskId}/submit`, {
    note: 'Audio check passed.',
    links: ['https://example.com/audio-check'],
  });
  await gamma.signInAs('greta');
  await gamma.send('POST', `${gamma.at}/tasks/${taskId}/approve`, {});

  await test.step('As sole active lead, Greta is refused account deletion with plain guidance', async () => {
    await openProfile(page, gamma.slug);
    const deleteButton = page.getByRole('button', { name: 'Delete my account' });
    await deleteButton.scrollIntoViewIfNeeded();
    await deleteButton.click();
    const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await dialog.getByRole('button', { name: 'Delete my account' }).click();
    const refusal = page
      .getByRole('alert')
      .filter({ hasText: 'Make another member a lead before deleting your account.' });
    await expect(closeUp(refusal)).toBeVisible();
  });

  await test.step('Nora opens Delete my account and confirms in the sheet', async () => {
    await gamma.signInAs('nora');
    await openProfile(page, gamma.slug);
    const deleteButton = page.getByRole('button', { name: 'Delete my account' });
    await deleteButton.scrollIntoViewIfNeeded();
    await deleteButton.click();
    const dialog = page.getByRole('dialog', { name: 'Delete your account?' });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeFocused();
    await dialog.getByRole('button', { name: 'Delete my account' }).click();
    await expect(page).toHaveURL('/');
    const notice = page.getByRole('status').filter({ hasText: 'Your account has been deleted.' });
    await expect(closeUp(notice)).toBeVisible();
    await caption(page, 'Nora deletes her account and lands signed out', 'bottom');
  });

  await test.step('Past work stays intact under Former member with Nora’s name removed', async () => {
    await gamma.signInAs('greta');
    await page.goto(`/${gamma.slug}/task/${taskId}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Confirm auditorium audio' }),
    ).toBeVisible();
    const formerLine = page.getByText(`${formerMemberName} finished this task.`);
    await formerLine.scrollIntoViewIfNeeded();
    await expect(closeUp(formerLine)).toBeVisible();
    await expect(page.getByText('Tested microphones in room B.')).toBeVisible();
    await expect(page.locator('main')).not.toContainText(names.nora);
  });
});

test('AC3: As a lead, I can export the chapter’s content @phone', async ({ page }) => {
  const gamma = await gammaWith(page, { nora: 'member' });

  // Nora writes private records that must never appear in the chapter export.
  await gamma.signInAs('nora');
  await recorded(page, gamma, {
    on: 'Nora private focus for AC3',
    minutes: 25,
    done: 'Private AC3 summary.',
  });
  await gamma.send('POST', `${gamma.at}/goals`, {
    id: crypto.randomUUID(),
    title: 'Nora private goal for AC3',
    note: 'Do not export to chapter JSON',
    sharedWithLeads: false,
  });
  // Confirm regular member is refused direct API chapter export.
  const memberDenied = await page.request.get(`${gamma.at}/export`);
  expect(memberDenied.status()).toBe(403);

  await gamma.signInAs('greta');
  await test.step('Greta opens Settings and exports shared chapter content as JSON', async () => {
    await openSettings(page, gamma.slug);
    await stopClock(page);
    const exportButton = page.getByRole('button', { name: 'Export chapter content' });
    await exportButton.scrollIntoViewIfNeeded();
    const [download] = await Promise.all([page.waitForEvent('download'), exportButton.click()]);
    expect(download.suggestedFilename()).toBe(`nucleate-${gamma.slug}-chapter-export.json`);
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const raw = await readFile(filePath, 'utf8');
    await expect(
      closeUp(page.getByText('Chapter content exported.', { exact: true })),
    ).toBeVisible();

    const parsed = chapterContentExportSchema.parse(JSON.parse(raw));
    expect(parsed.chapter.slug).toBe(gamma.slug);
    expect(parsed.playbooks.length).toBeGreaterThan(0);
    expect(parsed.members.map((member) => member.name)).toContain(names.greta);

    expect(raw).not.toContain('Nora private focus for AC3');
    expect(raw).not.toContain('Nora private goal for AC3');
    expect(raw).not.toContain('@nucleate.test');
  });
  await page.clock.resume();
});

test('AC4: A privacy page says in plain words what is stored, where and for how long @phone', async ({
  page,
}) => {
  await test.step('Signed out, a visitor opens Privacy from the sign-in screen', async () => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Sign in to your chapter' }),
    ).toBeVisible();
    const link = page.getByRole('link', { name: 'Privacy' });
    await expect(link).toBeVisible();
    await link.click();
    await expect(page).toHaveURL('/privacy');
    const heading = page.getByRole('heading', { level: 1, name: 'Privacy' });
    await expect(closeUp(heading)).toBeVisible();
  });

  await test.step('The privacy page explains what is stored, where, and for how long in plain English', async () => {
    const whereHeading = page.getByRole('heading', { level: 2, name: 'Where it is stored' });
    await whereHeading.scrollIntoViewIfNeeded();
    await expect(closeUp(whereHeading)).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'What is stored' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 2, name: 'For how long' })).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Who is responsible and your rights' }),
    ).toBeVisible();
    await expect(page.locator('main')).toContainText('European Union');
    await expect(page.locator('main')).toContainText('Resend');
    await expect(page.locator('main')).toContainText('United States');
    await expect(page.locator('main')).toContainText('Former member');
    await expectNoAccessibilityViolations(page);
  });

  await test.step('The privacy page fits cleanly from narrowest phone to desktop', async () => {
    const originalViewport = page.viewportSize();
    try {
      for (const viewport of [narrowest, phone, desktop]) {
        await page.setViewportSize(viewport);
        expect(await misfits(page), `${viewport.width}px`).toEqual([]);
      }
    } finally {
      if (originalViewport) await page.setViewportSize(originalViewport);
    }
  });

  await test.step('Signed in, a member can open Privacy from Your profile', async () => {
    const gamma = await gammaWith(page, { nora: 'member' });
    await gamma.signInAs('nora');
    await openProfile(page, gamma.slug);
    const link = page.getByRole('link', { name: 'Read our privacy page' });
    await link.scrollIntoViewIfNeeded();
    await link.click();
    await expect(page).toHaveURL('/privacy');
    await expect(closeUp(page.getByRole('heading', { level: 1, name: 'Privacy' }))).toBeVisible();
  });
});
