import { outboxSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { readSettings } from '../scripts/lib/local-settings.mjs';
import { test } from './support/evidence';
import { gammaWith } from './support/gamma';
import { returnToMemberTab } from './support/member-tab';

for (const screen of ['welcome', 'profile', 'invitations'] as const) {
  test(`the verified ${screen} restores the visible edit and gives recovery the keyboard @phone`, async ({
    page,
  }, info) => {
    if (info.project.name === 'verify') await page.setViewportSize({ width: 1440, height: 900 });
    const chapter = await gammaWith(page, { nora: 'member' });
    const email = 'guest.' + chapter.slug + '@nucleate.test';
    if (screen !== 'profile') {
      const people = Array.from({ length: screen === 'welcome' ? 1 : 10 }, (_, i) => ({
        email: i ? String(i) + email : email,
        role: 'member',
      }));
      await chapter.send('POST', chapter.at + '/invitations', { people }, 201);
    }
    if (screen === 'welcome') {
      const outbox = await page.request.get('/api/demo/outbox?to=' + email, {
        headers: { Authorization: 'Bearer ' + (readSettings().SEED_TOKEN ?? '') },
      });
      const href = outboxSchema.parse(await outbox.json())[0]?.link;
      if (!href) throw new Error('Missing demo invitation');
      await page.context().clearCookies();
      await page.goto(href);
      await page.getByRole('button', { name: 'Accept invitation', exact: true }).click();
    } else await page.goto('/' + chapter.slug + '/' + screen);
    const field =
      screen === 'invitations'
        ? page.getByRole('button', { name: /^Send again to/ }).last()
        : page.locator('input[name="wants"]');
    await field.focus();
    if (screen !== 'invitations') {
      await field.fill('Working with volunteers');
      await field.evaluate((el: HTMLInputElement) => {
        el.setSelectionRange(2, 9, 'backward');
      });
    }
    const before = await field.evaluate((el) => {
      el.scrollIntoView({ block: 'center' });
      return el.getBoundingClientRect().top;
    });
    const verify = {
      url: chapter.at + (screen === 'invitations' ? '/invitations' : '/me'),
      covered: () => expect(field).toHaveCount(0),
    };
    const restored = async () => {
      await expect(field).toBeFocused();
      await expect(field).toBeInViewport({ ratio: 1 });
      expect(
        Math.abs((await field.evaluate((el) => el.getBoundingClientRect().top)) - before),
      ).toBeLessThan(8);
      if (screen !== 'invitations') {
        await expect(field).toHaveValue('Working with volunteers');
        expect(
          await field.evaluate((el: HTMLInputElement) => [
            el.selectionStart,
            el.selectionEnd,
            el.selectionDirection,
          ]),
        ).toEqual([2, 9, 'backward']);
      }
    };
    await returnToMemberTab(page, { ...verify, afterRelease: restored });
    const main = page.getByRole('main');
    await returnToMemberTab(page, {
      ...verify,
      verificationStatus: 503,
      afterRelease: async () => {
        await expect(main.getByRole('alert')).toBeVisible();
        await expect(main.getByRole('button', { name: 'Try again' })).toBeFocused();
        if (screen === 'welcome')
          await expect(main.getByRole('heading', { name: /Welcome/ })).toBeVisible();
      },
    });
    const retry = main.getByRole('button', { name: 'Try again' });
    if (info.project.name === 'phone') await retry.tap();
    else await retry.press('Enter');
    await restored();
    await returnToMemberTab(page, {
      ...verify,
      switchAccount: () => chapter.signInAs('nora'),
      afterRelease: async () => {
        await expect(main.getByRole('link', { name: 'Reload page' })).toBeFocused();
        if (screen === 'welcome')
          await expect(main.getByRole('heading', { name: /Welcome/ })).toBeVisible();
        await expect(page.getByRole('button', { name: 'More' })).toHaveCount(0);
        await expect(main).not.toContainText('Gamma');
        await verify.covered();
      },
    });
  });
}
