import { outboxSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { expectNoAccessibilityViolations } from './support/accessibility';
import { closeUp, test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { misfits } from './support/measure';

// Story 12.3 (NA-77): See what is new (R26, R27).
test.use({ serviceWorkers: 'allow' });

const { SEED_TOKEN } = readSettings();
const bearer = (token = '') => ({ Authorization: `Bearer ${token}` });

test(
  'AC1: When a new version is ready I am asked to refresh, and nothing I was writing is lost',
  { tag: '@phone' },
  async ({ page }) => {
    const chapter = await gammaWith(page, { nora: 'member' });
    await chapter.signInAs('nora');
    await page.goto(`/${chapter.slug}/task/new`);

    const draftTitle = 'Check welcome desk signs before doors open';
    const draftWhy = 'Guests find check-in right away.';
    const titleField = page.getByLabel('Title');
    const whyField = page.getByLabel('Why it matters');
    await expect(titleField).toBeVisible();

    await test.step('Member writes a task draft before an update arrives', async () => {
      await titleField.fill(draftTitle);
      await whyField.fill(draftWhy);
      await expect(closeUp(titleField)).toHaveValue(draftTitle);
      await expect(page.getByText('A new version is ready.')).toHaveCount(0);
    });

    await test.step('Calm notice asks to refresh when an update is ready', async () => {
      await page.evaluate(() => {
        window.dispatchEvent(new Event('nucleate-app-update-ready'));
      });
      const heading = page.getByText('A new version is ready.');
      await expect(closeUp(heading)).toBeVisible();
      await expect(page.getByRole('button', { name: 'Refresh' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Later' })).toBeVisible();
      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    });

    await test.step('Refreshing reloads and restores the unsaved draft', async () => {
      await Promise.all([
        page.waitForEvent('load'),
        page.getByRole('button', { name: 'Refresh' }).click(),
      ]);
      await expect(closeUp(titleField)).toHaveValue(draftTitle);
      await expect(whyField).toHaveValue(draftWhy);
      // Saved draft must be cleared immediately after restore.
      const remaining = await page.evaluate(() => sessionStorage.getItem('nucleate:update-drafts'));
      expect(remaining).toBeNull();
    });

    await test.step('Choosing Later hides the notice and keeps the draft', async () => {
      await page.evaluate(() => {
        window.dispatchEvent(new Event('nucleate-app-update-ready'));
      });
      await expect(page.getByText('A new version is ready.')).toBeVisible();
      await page.getByRole('button', { name: 'Later' }).click();
      await expect(page.getByText('A new version is ready.')).toHaveCount(0);
      await expect(closeUp(titleField)).toHaveValue(draftTitle);
    });

    await test.step('Restored draft submits cleanly from React state', async () => {
      await page.getByRole('button', { name: 'Suggest a task' }).click();
      await expect(page).toHaveURL(new RegExp(`/${chapter.slug}/board$`));
      const suggestedLink = page.getByRole('link', { name: draftTitle });
      await suggestedLink.scrollIntoViewIfNeeded();
      await expect(closeUp(suggestedLink)).toBeVisible();
    });
  },
);

test(
  'AC2: What’s new lists each release in plain words',
  { tag: '@phone' },
  async ({ page, as }) => {
    await as('alpha.member1');
    await page.goto('/alpha/profile');

    await test.step('Member opens What’s new from their profile', async () => {
      const link = page.getByRole('link', { name: 'See what’s new' });
      await link.scrollIntoViewIfNeeded();
      await link.click();
      await expect(page).toHaveURL(/\/alpha\/whats-new$/);
      const heading = page.getByRole('heading', { name: 'What’s new', level: 1 });
      await expect(closeUp(heading)).toBeVisible();
    });

    await test.step('Releases appear newest first in plain English', async () => {
      await expect(page.getByRole('heading', { name: 'What’s new', level: 1 })).toBeVisible();
      const latestHeading = page.getByRole('heading', {
        name: 'Updates without losing your place',
        level: 2,
      });
      await expect(closeUp(latestHeading)).toBeVisible();

      const titles = await page.locator('main h2').allInnerTexts();
      expect(titles).toEqual([
        'Updates without losing your place',
        'Install on your phone or computer',
        'Partners, feedback, and chapter health',
      ]);
      await expect(page.getByText('Version 1.3.0')).toBeVisible();
      await expect(page.getByText('Version 1.2.0')).toBeVisible();
      await expect(page.getByText('Version 1.1.0')).toBeVisible();

      // Non-lead member does not see lead-only email send controls.
      await expect(page.getByRole('button', { name: 'Preview email' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Send release notes' })).toHaveCount(0);

      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    });
  },
);

test(
  'AC3: Members who opted in get the release notes by email, sent by a lead after reading a preview',
  { tag: '@phone' },
  async ({ page }) => {
    const chapter = await gammaWith(page, { nora: 'member', carl: 'member' });

    await test.step('Member opts in to release emails (off by default)', async () => {
      await chapter.signInAs('nora');
      await page.goto(`/${chapter.slug}/profile`);

      const toggle = page.getByRole('checkbox', { name: 'Release notes by email' });
      await toggle.scrollIntoViewIfNeeded();
      await expect(toggle).not.toBeChecked();
      await toggle.check();
      await expect(closeUp(toggle)).toBeChecked();
      await expect(page.getByText('Release emails turned on.')).toBeVisible();

      // Preference persists across reload.
      await page.reload();
      const afterReload = page.getByRole('checkbox', { name: 'Release notes by email' });
      await afterReload.scrollIntoViewIfNeeded();
      await expect(afterReload).toBeChecked();
    });

    await test.step('Lead previews email and recipient count before send', async () => {
      await chapter.signInAs('greta');
      await page.goto(`/${chapter.slug}/whats-new`);
      await expect(page.getByRole('heading', { name: 'What’s new', level: 1 })).toBeVisible();

      // Send button is hidden until the lead opens a preview.
      await expect(page.getByRole('button', { name: 'Send release notes' })).toHaveCount(0);

      await page.getByRole('button', { name: 'Preview email' }).first().click();
      const previewRegion = page.getByRole('region', { name: 'Email preview' });
      await expect(previewRegion).toBeVisible();
      const countLine = previewRegion.getByText('1 opted-in member will receive this email.');
      await expect(countLine).toBeVisible();
      await countLine.evaluate((el) => {
        el.scrollIntoView({ block: 'center' });
      });
      await expect(closeUp(countLine)).toBeVisible();

      // Preview never exposes members' personal email addresses.
      const previewContent = await previewRegion.innerText();
      expect(previewContent).toContain('Subject: What’s new in nucleate.app (1.3.0)');
      expect(previewContent).not.toContain('@nucleate.test');

      expect(await misfits(page)).toEqual([]);
      await expectNoAccessibilityViolations(page);
    });

    await test.step('Lead sends notes; only opted-in members get email', async () => {
      await page.getByRole('button', { name: 'Send release notes' }).click();

      const sentStatus = page.getByText(/Sent .* to 1 member\./);
      await expect(closeUp(sentStatus)).toBeVisible();

      // Opted-in member (Nora) received the release email; opted-out member (Carl) did not.
      const noraOutbox = await page.request.get(`/api/demo/outbox?to=${chapter.email('nora')}`, {
        headers: bearer(SEED_TOKEN),
      });
      const noraMail = outboxSchema.parse(await noraOutbox.json());
      expect(noraMail.some((m) => m.link === `/${chapter.slug}/whats-new`)).toBe(true);

      const carlOutbox = await page.request.get(`/api/demo/outbox?to=${chapter.email('carl')}`, {
        headers: bearer(SEED_TOKEN),
      });
      const carlMail = outboxSchema.parse(await carlOutbox.json());
      expect(carlMail.some((m) => m.link === `/${chapter.slug}/whats-new`)).toBe(false);
    });
  },
);
