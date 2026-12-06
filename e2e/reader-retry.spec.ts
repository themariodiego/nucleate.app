import { expect } from '@playwright/test';
import { desktop } from '../scripts/lib/screens.mjs';
import { retryAfterFailure } from './support/reading-retry';
import { test } from './support/evidence';
import { holdMemberResponse, returnToMemberTab } from './support/member-tab';

test.beforeEach(async ({ page }, info) => {
  if (info.project.name === 'verify') await page.setViewportSize(desktop.viewport);
});

for (const [kind, path, resource, title, error] of [
  [
    'person',
    'people/member-demo-alpha.member2',
    'people/member-demo-alpha.member2',
    'Anton Example',
    'This screen could not be loaded',
  ],
  [
    'publication',
    'publications/alpha-welcome',
    'feed/publications/alpha-welcome',
    'Winter welcome evening',
    'This item could not be loaded',
  ],
] as const) {
  for (const when of ['on its first read', 'after a tab return'] as const) {
    test(`A copied ${kind} address recovers keyboard focus once after failing ${when} @phone`, async ({
      page,
      as,
    }) => {
      await as('alpha.member1');
      const url = '/api/c/alpha/' + resource;
      const heading = page.getByRole('heading', { name: title, exact: true });
      const failure = page.getByRole('heading', { name: error });
      const retry = page.getByRole('button', { name: 'Try again' });
      const covered = () => expect(heading).toHaveCount(0);
      if (when === 'on its first read') {
        const refuse = await holdMemberResponse(page, url, 'GET', { status: 503 });
        try {
          await page.goto('/alpha/' + path);
          expect(await refuse.held).toBe(200);
          refuse.release();
          await expect(failure).toBeVisible();
        } finally {
          await refuse.remove();
        }
      } else {
        await page.goto('/alpha/' + path);
        await expect(heading).toBeVisible();
        await expect(heading).not.toBeFocused();
        await returnToMemberTab(page, {
          url,
          covered,
          verificationStatus: 503,
          afterRelease: () => expect(failure).toBeVisible(),
        });
      }
      await expect(failure).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(retry).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(heading).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(
        page.getByRole('link', {
          name: kind === 'publication' ? 'Event details' : 'Home',
          exact: true,
        }),
      ).toBeFocused();
      // Start the next visit with no focused card control; an earlier retry has spent its claim.
      await page.getByRole('main').click({ position: { x: 1, y: 1 } });
      await returnToMemberTab(page, {
        url,
        covered,
        afterRelease: async () => {
          await expect(heading).toBeVisible();
          await expect(heading).not.toBeFocused();
        },
      });
      await returnToMemberTab(page, {
        url,
        covered,
        verificationStatus: 503,
        afterRelease: () => expect(failure).toBeFocused(),
      });
      const pending = await holdMemberResponse(page, url, 'GET');
      try {
        await retry.press('Enter');
        expect(await pending.held).toBe(200);
        await page.keyboard.press('Tab');
        const home = page.getByRole('link', { name: 'Home', exact: true });
        await expect(home).toBeFocused();
        pending.release();
        await expect(heading).toBeVisible();
        await expect(home).toBeFocused();
      } finally {
        await pending.remove();
      }
    });
  }

  test(`A failed retry on a copied ${kind} ends its keyboard request @phone`, async ({
    page,
    as,
  }) => {
    await as('alpha.member1');
    await page.goto('/alpha/' + path);
    await retryAfterFailure(
      page,
      '/api/c/alpha/' + resource,
      page.getByRole('heading', { name: title, exact: true }),
      error,
    );
  });
}
