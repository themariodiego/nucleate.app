import { meSchema } from '@nucleate/shared';
import { expect } from '@playwright/test';
import { test } from './support/evidence';
import { gammaWith, ownPage } from './support/gamma';
import { inbox } from './support/inbox';
import { returnToMemberTab } from './support/member-tab';

// The desktop case opens a real browser tab. Whole Chromium reports its window and navigation
// together; the headless shell can load a background tab without delivering its page event.
test.use({ channel: 'chromium' });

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
    const activate = returning === 'original' && test.info().project.name === 'verify';
    const tab = activate
      ? await Promise.all([
          page.context().waitForEvent('page'),
          link.click({ modifiers: ['Control'] }),
        ]).then(([opened]) => opened)
      : await page.context().newPage();
    if (returning === 'expired') {
      binding.set('notice', 'expired-demo-notice');
      address.hash = binding.toString();
    }
    // The popup event precedes its first document navigation. Wait for the browser to load the
    // actual bound destination before sending a key to its task editor.
    if (activate) await tab.waitForURL(address.href, { waitUntil: 'load' });
    else await tab.goto(address.href);
    await tab.bringToFront();
    if (returning === 'expired') {
      await tab.getByRole('link', { name: 'Open Notifications' }).press('Enter');
      await expect(tab).toHaveURL('/' + chapter.slug + '/notifications');
      return;
    }
    const claim = tab.getByRole('button', { name: 'Claim task' });
    await expect(claim).toBeVisible();
    await claim.press('Enter');
    const note = tab.getByLabel('What you did', { exact: true });
    await note.fill('Prepare the signs');
    await note.evaluate((field: HTMLTextAreaElement) => {
      field.setSelectionRange(8, 11, 'backward');
    });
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

test('a withdrawn unread cheer opens the inbox from its saved Home address @phone', async ({
  page,
  browser,
}) => {
  const chapter = await gammaWith(page, { nora: 'member' });
  const lead = await browser.newContext({ storageState: await page.context().storageState() });
  try {
    await chapter.signInAs('nora');
    const { member } = meSchema.parse(await (await chapter.send('GET', chapter.at + '/me')).json());
    const cheer = async (on: boolean) => {
      expect(
        (
          await lead.request.put(chapter.at + '/feed/member-' + member.id + '/cheer', {
            headers: ownPage(),
            data: { on },
          })
        ).status(),
      ).toBe(200);
    };
    await cheer(true);
    await page.goto('/' + chapter.slug + '/home');
    const notice = page.getByRole('link', { name: /cheer.*on.*Nora Example/ });
    await expect(notice).toBeVisible();
    const address = await notice.evaluate((a: HTMLAnchorElement) => a.href);
    await cheer(false);
    await expect(notice).toHaveCount(0);
    const tab = await page.context().newPage();
    await tab.goto(address);
    await tab.bringToFront();
    await expect(
      tab.getByText('This notification has expired or is no longer available.'),
    ).toBeVisible();
    await tab.getByRole('link', { name: 'Open Notifications' }).press('Enter');
    await expect(tab).toHaveURL('/' + chapter.slug + '/notifications');
  } finally {
    await lead.close();
  }
});
