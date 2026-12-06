import { expect, type Locator, type Page } from '@playwright/test';
import { returnToMemberTab } from './member-tab';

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
