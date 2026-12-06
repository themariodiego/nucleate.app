import { expect, type Locator, type Page } from '@playwright/test';
import { holdMemberResponse, returnToMemberTab } from './member-tab';

/** Recover a long copied record while the reader is at its end with no focused card control. */
export async function retryBelowTitle(page: Page, url: string, heading: Locator) {
  await expect(heading).toBeVisible();
  await expect(heading).not.toBeFocused();
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.wheel(0, 8000);
  await expect(heading).not.toBeInViewport();
  const position = await page.evaluate(() => scrollY);
  const again = page.getByRole('button', { name: 'Try again' });
  await returnToMemberTab(page, {
    url,
    verificationStatus: 503,
    covered: () => expect(heading).toHaveCount(0),
    afterRelease: () => expect(again).toBeVisible(),
  });
  await again.press('Enter');
  await expect(heading).toBeFocused();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(position);
  await expect(heading).not.toBeInViewport();
}

/** A second refusal ends that keyboard gesture. Only a fresh retry can claim the title. */
export async function retryAfterFailure(page: Page, url: string, heading: Locator, error: string) {
  const failure = page.getByRole('heading', { name: error });
  const retry = page.getByRole('button', { name: 'Try again' });
  const main = page.getByRole('main');
  const covered = () => expect(heading).toHaveCount(0);
  const failTwice = async () => {
    await returnToMemberTab(page, {
      url,
      covered,
      verificationStatus: 503,
      afterRelease: () => expect(failure).toBeFocused(),
    });
    const second = await holdMemberResponse(page, url, 'GET', { status: 503 });
    try {
      await page.keyboard.press('Tab');
      await expect(retry).toBeFocused();
      await page.keyboard.press('Enter');
      expect(await second.held).toBe(200);
      await expect(failure).toHaveCount(0);
      second.release();
      await expect(failure).toBeFocused();
    } finally {
      await second.remove();
    }
  };
  const automaticRead = async () => {
    await main.click({ position: { x: 1, y: 1 } });
    await expect(main).toBeFocused();
    await returnToMemberTab(page, {
      url,
      covered,
      afterRelease: async () => {
        await expect(heading).toBeVisible();
        await expect(main).toBeFocused();
      },
    });
  };
  await expect(heading).toBeVisible();
  await failTwice();
  await automaticRead();
  await failTwice();
  await page.keyboard.press('Tab');
  await expect(retry).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(heading).toBeFocused();
  // This time the verified title itself held focus before both reads failed.
  await failTwice();
  await automaticRead();
}
