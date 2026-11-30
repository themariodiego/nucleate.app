import { expect, type Locator, type Page } from '@playwright/test';

/** Assert both the active element and where the browser's next real Tab lands. */
export async function expectFocusThenTab(current: Locator, next: Locator) {
  // The current control may span the loading and settled states. Wait for the destination.
  await expect(next).toBeVisible();
  await expect(current).toBeFocused();
  await current.page().keyboard.press('Tab');
  await expect(next).toBeFocused();
}

/** Hold matching requests, including repeated reads on mount. A later gate can replace this answer. */
export async function holdAnswers(page: Page, url: string) {
  let arrived!: () => void;
  const requested = new Promise<void>((resolve) => {
    arrived = resolve;
  });
  let answer!: (success: boolean) => void;
  const gate = new Promise<boolean>((resolve) => {
    answer = resolve;
  });
  await page.route(url, async (route) => {
    arrived();
    if (await gate) await route.continue();
    else await route.fulfill({ status: 503 });
  });
  return { requested, answer };
}
