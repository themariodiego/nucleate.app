import { outboxSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

test('a lead matches two invitations to their unfinished registrations and removes only the intended one @phone', async ({
  page,
  browser,
}) => {
  const chapter = await gammaWith(page, { carl: 'member', nora: 'member' });
  const emails = ['first', 'second'].map((name) => name + '.' + chapter.slug + '@nucleate.test');
  await page.goto('/' + chapter.slug + '/invitations');
  await page.getByLabel('Email addresses').fill(emails.join(', '));
  await page.getByRole('button', { name: 'Send invitations' }).press('Enter');
  const contexts = [];
  const references: string[] = [];
  try {
    for (const email of emails) {
      const row = page
        .getByRole('listitem')
        .filter({ has: page.getByText(email, { exact: true }) });
      const label = row.getByText(/^Registration [a-f0-9-]+$/i);
      await expect(label).toBeVisible();
      const reference = await label.innerText();
      references.push(reference);
      if (email === emails[1]) {
        const resent = page.waitForResponse((response) => response.url().endsWith('/resend'));
        await row.getByRole('button', { name: 'Send again to ' + email }).press('Enter');
        expect((await resent).status()).toBe(204);
        await page.reload();
        await expect(label).toHaveText(reference);
      }
      const letters = await page.request.get('/api/demo/outbox?to=' + email, {
        headers: { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') },
      });
      const link = outboxSchema.parse(await letters.json())[0]?.link;
      if (!link) throw new Error('Missing test invitation');
      expect(reference).not.toContain(new URL(link).hash.slice(1));
      const context = await browser.newContext({ viewport: page.viewportSize() });
      contexts.push(context);
      const holder = await context.newPage();
      await holder.goto(link);
      await holder.getByRole('button', { name: 'Accept invitation', exact: true }).click();
      await expect(holder.getByRole('textbox', { name: 'Name', exact: true })).toBeFocused();
      await expect(holder.getByText(reference, { exact: true })).toBeVisible();
    }
    const [first, second] = references;
    if (!first || !second) throw new Error('Both registration references must be visible.');
    expect(first).not.toBe(second);
    await page.goto('/' + chapter.slug + '/people');
    const registration = page
      .getByRole('listitem')
      .filter({ has: page.getByText(second, { exact: true }) });
    const search = page.getByRole('searchbox', { name: 'Search by name or skill' });
    await expect(page.getByText(first, { exact: true })).toBeVisible();
    for (const email of emails) await expect(page.getByText(email, { exact: true })).toHaveCount(0);
    await registration.getByRole('button', { name: 'Remove ' + second }).press('Enter');
    const confirm = registration.getByRole('button', { name: 'Confirm removal' });
    const back = (chooseSearch = false) =>
      returnToMemberTab(page, {
        url: chapter.at + '/people?awaitingName=1',
        covered: () => expect(confirm).toHaveCount(0),
        whileHeld: async () => {
          await page.evaluate(() => {
            window.scrollTo(0, 0);
          });
          if (chooseSearch) await search.focus();
        },
      });
    await back(true);
    await expect(search).toBeFocused();
    await confirm.focus();
    await back();
    await expect(confirm).toBeFocused();
    await expect(confirm).toBeInViewport({ ratio: 1 });
    const target = chapter.at + '/people/*';
    await page.route(target, (route) => route.fulfill({ status: 503 }));
    await confirm.press('Enter');
    const retry = registration.getByRole('button', { name: 'Try again' });
    await expect(retry).toBeFocused();
    await expect(retry).toBeInViewport({ ratio: 1 });
    await expect(registration.getByRole('alert')).toBeInViewport({ ratio: 1 });
    await page.unroute(target);
    const save = await holdMemberResponse(page, target, 'PATCH', { beforeCommit: true });
    try {
      await retry.press('Enter');
      await save.held;
      const bell = page.getByRole('banner').getByRole('link', { name: /Notifications/ });
      await bell.focus();
      save.release();
      await expect(page.getByText('Membership removed.')).toBeVisible();
      await expect(bell).toBeFocused();
    } finally {
      await save.remove();
    }
    await expect(page.getByText(first, { exact: true })).toBeVisible();
    await expect(page.getByText(second, { exact: true })).toHaveCount(0);
    const [retained, removed] = contexts;
    if (!retained || !removed) throw new Error('Both invitees need their own sessions.');
    expect((await retained.request.get(chapter.at + '/me')).status()).toBe(200);
    expect((await removed.request.get(chapter.at + '/me')).status()).toBe(404);
  } finally {
    await Promise.all(contexts.map((context) => context.close()));
  }
});
