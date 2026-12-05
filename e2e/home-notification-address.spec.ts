import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { inbox } from './support/inbox';
import { returnToMemberTab } from './support/member-tab';

for (const returning of ['original', 'replacement', 'expired'] as const) {
  test(`Home notification address opens a new tab for the ${returning} recipient visit @phone`, async ({
    page,
  }) => {
    const { chapter, member } = await inbox(page);
    await page.goto('/' + chapter.slug + '/home');
    const link = page.getByRole('list', { name: 'Notifications' }).getByRole('link').first();
    await expect(link).toBeVisible();
    const address = new URL(await link.evaluate((a: HTMLAnchorElement) => a.href));
    const binding = new URLSearchParams(address.hash.slice(1));
    expect(binding.get('recipient')).toBe(member.id);
    expect(binding.get('notice')).toBe(await link.getAttribute('data-member-focus'));
    const tab = await page.context().newPage();
    if (returning === 'expired') {
      binding.set('notice', 'expired-demo-notice');
      address.hash = binding.toString();
    }
    await tab.goto(address.href);
    await tab.bringToFront();
    if (returning === 'expired') {
      await tab.getByRole('link', { name: 'Open Notifications' }).press('Enter');
      await expect(tab).toHaveURL('/' + chapter.slug + '/notifications');
      return;
    }
    await tab.getByRole('button', { name: 'Claim task' }).press('Enter');
    const note = tab.getByLabel('What you did', { exact: true });
    await note.fill('Prepare the signs');
    await note.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(8, 11, 'backward'));
    await returnToMemberTab(tab, {
      url: chapter.at + '/notifications/preferences',
      covered: () => expect(note).toHaveCount(0),
      ...(returning === 'replacement' && {
        switchAccount: async () => {
          await chapter.signInAs('greta');
        },
      }),
      afterRelease: async () => {
        if (returning === 'replacement') {
          await expect(tab.getByRole('button', { name: 'Reload page' })).toBeVisible();
          await expect(note).toHaveCount(0);
        } else {
          await expect(note).toBeFocused();
          await expect(note).toHaveValue('Prepare the signs');
          expect(
            await note.evaluate((field: HTMLTextAreaElement) => [
              field.selectionStart,
              field.selectionEnd,
              field.selectionDirection,
            ]),
          ).toEqual([8, 11, 'backward']);
        }
      },
    });
  });
}
