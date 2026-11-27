import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

/** The rules of WCAG 2.2 at levels A and AA, which docs/DESIGN.md, section 8, calls the floor. */
const wcag22aa = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/**
 * Runs axe on the screen as it is now. It fails on anything axe finds, and on anything axe could not
 * work out, which a person would otherwise have to look at: contrast over a gradient or under
 * something that lies on top, for one. A machine finds only part of what WCAG asks, so this is a
 * floor under the design review, not a replacement for it. Under a contrast theme (`forcedColors`
 * emulated) axe cannot work out the theme's own colours, so that one rule is left out there and
 * every other is still checked; the colours are the theme's to get right.
 */
export async function expectNoAccessibilityViolations(
  page: Page,
  { underTheme = false }: { underTheme?: boolean } = {},
): Promise<void> {
  // Legacy mode: otherwise axe opens a blank page to gather its results in, and a recording would
  // film that page as a second, one-second video beside the film of the test. The app has no frames
  // from elsewhere, which is all that legacy mode leaves untested.
  const axe = new AxeBuilder({ page })
    .withTags(wcag22aa)
    .disableRules(underTheme ? ['color-contrast'] : [])
    .setLegacyMode();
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
