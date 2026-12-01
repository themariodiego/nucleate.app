import { expect, test } from '@playwright/test';
import { connectorClient } from './support/connector-client';
import { gammaWith } from './support/gamma';

test('the chapter chooser fits its longest names and keeps them legible', async ({ page }) => {
  const { slug } = await gammaWith(page);
  const names = ['Greater London Universities and Biotechnology Research Group', 'W'.repeat(60)];
  await page.route('**/api/session', (route) =>
    route.fulfill({
      json: { chapters: names.map((name, i) => ({ name, slug: i ? 'other' : slug })) },
    }),
  );
  const client = connectorClient('Chapter test client');
  await page.goto((await client.askToConnect()).href);
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(viewport);
    for (const name of names) {
      const button = page.getByRole('button', { name, exact: true });
      await expect(button).toBeVisible();
      const bounds = await button.evaluate((element) => {
        const card = element.closest('main > div:last-child')?.getBoundingClientRect();
        if (!card) throw new Error('Chapter choice has no card');
        const box = element.getBoundingClientRect();
        const label = document.createRange();
        label.selectNodeContents(element);
        return {
          insideCard: box.left >= card.left && box.right <= card.right && card.right <= innerWidth,
          labelFits: Array.from(label.getClientRects()).every(
            (rect) =>
              rect.left >= box.left &&
              rect.right <= box.right &&
              rect.top >= box.top &&
              rect.bottom <= box.bottom,
          ),
          height: box.height,
        };
      });
      expect(bounds.insideCard, name).toBe(true);
      expect(bounds.labelFits, name).toBe(true);
      expect(bounds.height).toBeGreaterThanOrEqual(44);
    }
  }
});
