import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** The rules of WCAG 2.2 at levels A and AA, which docs/DESIGN.md, section 8, calls the floor. */
const wcag22aa = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Runs axe on the screen as it is now and fails on anything it finds. A machine finds only part of
 * what WCAG asks, so this is a floor under the design review, not a replacement for it.
 */
export async function expectNoAccessibilityViolations(page: Page): Promise<void> {
  // Legacy mode: otherwise axe opens a blank page to gather its results in, and that page becomes a
  // second, one-second video beside the recording of the test. The app has no frames from elsewhere,
  // which is all that legacy mode leaves untested.
  const axe = new AxeBuilder({ page }).withTags(wcag22aa).setLegacyMode();
  const { violations } = await axe.analyze();
  const found = violations.map(({ id, help, nodes }) => ({
    rule: id,
    help,
    where: nodes.map((node) => node.target.join(' ')),
  }));
  expect(found, 'Accessibility violations found by axe').toEqual([]);
}
