import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrastRatio, evaluatePaletteContrast, parseThemeColors } from './contrast.mjs';

const stylesCss = readFileSync(new URL('../../apps/web/src/styles.css', import.meta.url), 'utf8');

describe('WCAG 2.2 AA colour contrast across all palette tokens and chapter accents (NA-80 AC2)', () => {
  it('meets WCAG AA (>= 4.5:1 text, >= 3.0:1 UI boundaries) for every foreground/background pair', () => {
    const results = evaluatePaletteContrast(stylesCss);
    expect(results.length).toBeGreaterThanOrEqual(50);

    const failures = results
      .filter((entry) => !entry.pass)
      .map(
        (entry) =>
          `${entry.label}: ${entry.fg} on ${entry.bg} = ${entry.ratio.toFixed(2)}:1 (needs >= ${entry.minimum}:1)`,
      );

    expect(failures, 'Token pairs below WCAG 2.2 AA contrast').toEqual([]);
  });

  it('maps yellow chapter accent-ink to black instead of low-contrast yellow-ink', () => {
    const { tokens, accents } = parseThemeColors(stylesCss);
    // Brand dark yellow (#ec8200) is below 3:1 on light backgrounds and must never carry text.
    expect(
      contrastRatio(tokens['--color-yellow-ink'] ?? '', tokens['--color-yellow-tint'] ?? ''),
    ).toBeLessThan(3);
    expect(accents.yellow.ink).toBe(tokens['--color-ink']);
    expect(contrastRatio(accents.yellow.ink, accents.yellow.tint)).toBeGreaterThanOrEqual(18);
  });

  it('steps control borders on tinted surfaces to >= 4.5:1 across all four accents and red-tint', () => {
    const { tokens, accents, tintedBorderHex } = parseThemeColors(stylesCss);
    for (const [name, pair] of Object.entries(accents)) {
      expect(
        contrastRatio(tintedBorderHex, pair.tint),
        `control border on ${name}-tint`,
      ).toBeGreaterThanOrEqual(4.5);
    }
    expect(
      contrastRatio(tintedBorderHex, tokens['--color-red-tint'] ?? ''),
      'control border on red-tint',
    ).toBeGreaterThanOrEqual(4.5);
  });
});
