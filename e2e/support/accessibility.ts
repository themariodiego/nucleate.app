import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';
import { captionId } from './evidence';

/** The rules of WCAG 2.2 at levels A and AA, which docs/DESIGN.md, section 8, calls the floor. */
const wcag22aa = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Runs axe on the screen as it is now. It fails on anything axe finds, and on anything axe could not
 * work out, which a person would otherwise have to look at: contrast over a gradient or under
 * something that lies on top, for one. A machine finds only part of what WCAG asks, so this is a
 * floor under the design review, not a replacement for it.
 */
export async function expectNoAccessibilityViolations(page: Page): Promise<void> {
  // The caption strip of a recording is not part of the screen, and lies over a part of it. Without
  // it the check sees the screen as a person does. The next `say` puts it back.
  await page.locator(`#${captionId}`).evaluateAll((strips) => {
    for (const strip of strips) strip.remove();
  });
  // Legacy mode: otherwise axe opens a blank page to gather its results in, and that page becomes a
  // second, one-second video beside the recording of the test. The app has no frames from elsewhere,
  // which is all that legacy mode leaves untested.
  const axe = new AxeBuilder({ page }).withTags(wcag22aa).setLegacyMode();
  const { violations, incomplete } = await axe.analyze();
  const told = (results: typeof violations) =>
    results.map(({ id, help, nodes }) => ({
      rule: id,
      help,
      where: nodes.map((node) => node.target.join(' ')),
    }));
  expect(told(violations), 'Accessibility violations found by axe').toEqual([]);
  expect(told(incomplete), 'What axe could not work out').toEqual([]);
}
