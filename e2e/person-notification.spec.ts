import { meSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith, names } from './support/gamma';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

for (const entry of ['home', 'notifications'] as const) {
  test(`A person opened from ${entry} is read for the notification recipient @phone`, async ({
    page,
  }) => {
    const chapter = await gammaWith(page, { nora: 'member' });
    const home = '/' + chapter.slug + '/home';
    await page.goto(home);
    const joined = page.getByRole('listitem').filter({ hasText: 'Nora Example joined' });
    const cheered = page.waitForResponse(
      (response) => response.url().endsWith('/cheer') && response.ok(),
    );
    await joined.getByRole('button', { name: /Cheer/ }).click();
    await cheered;
    await expect(joined.getByRole('button', { name: /Cheer/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await chapter.signInAs('nora');
    await page.goto(home);
    if (entry === 'notifications') {
      await page
        .getByRole('banner')
        .getByRole('link', { name: /Notifications/ })
        .click();
    }
    const own = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json()).member;
    const url = chapter.at + '/people/' + own.id;
    const first = page.waitForResponse(url);
    await page.getByRole('link', { name: /cheer.*on.*Nora Example/ }).press('Enter');
    const profile = page.getByRole('heading', { name: names.nora, exact: true });
    await expect(profile).toBeVisible();
    const checkRead = async (read: Awaited<typeof first>) => {
      expect(read.status()).toBe(200);
      expect(await read.request().headerValue('X-Expected-Member')).toBe(own.id);
      expect(await read.headerValue('Set-Cookie')).toBeNull();
    };
    await checkRead(await first);

    const covered = () => expect(profile).toHaveCount(0);
    const verify = chapter.at + '/notifications/preferences';
    const next = page.waitForResponse(url);
    await returnToMemberTab(page, {
      url: verify,
      covered,
      afterRelease: async () => {
        await checkRead(await next);
        await expect(profile).toBeVisible();
      },
    });
    // A completed read for Nora may arrive after a different member signs in.
    const late = await holdMemberResponse(page, url, 'GET');
    try {
      const answer = page.waitForResponse(url);
      await page.reload();
      expect(await late.held).toBe(200);
      late.letNewThrough();
      await returnToMemberTab(page, {
        url: verify,
        switchAccount: async (other) => {
          await chapter.signInAs('greta');
          await other.goto(home);
          await expect(other.getByRole('banner').getByRole('link')).toHaveAccessibleName(/unread/);
        },
        covered,
        whileHeld: async () => {
          late.release();
          await checkRead(await answer);
        },
        afterRelease: async () => {
          await expect(page.getByRole('link', { name: 'Reload page' })).toBeVisible();
          await covered();
        },
      });
    } finally {
      await late.remove();
    }
    await page.goto('/' + chapter.slug + '/profile');
    await page.getByRole('button', { name: 'See how others see you' }).click();
    await expect(page.getByRole('heading', { name: names.greta, exact: true })).toBeVisible();
  });
}
