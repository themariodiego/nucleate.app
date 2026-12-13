/**
 * Pure WCAG 2.2 relative luminance & contrast calculations against `apps/web/src/styles.css`.
 */

/**
 * Converts a 6-digit `#rrggbb` hex colour to `[r, g, b]` channels in `0..255`.
 *
 * @param {string} hex
 * @returns {readonly [number, number, number]}
 */
export function hexToRgb(hex) {
  const normalized = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    throw new Error(`Expected 6-digit hex colour, received "${hex}"`);
  }
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
}

/**
 * WCAG 2.2 relative luminance of an sRGB colour `[r, g, b]` (0..255).
 *
 * @param {readonly [number, number, number]} rgb
 * @returns {number}
 */
export function relativeLuminance([r, g, b]) {
  /** @param {number} channel */
  const linear = (channel) => {
    const s = channel / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/**
 * WCAG 2.2 contrast ratio between two hex colours (`1` to `21`).
 *
 * @param {string} one
 * @param {string} other
 * @returns {number}
 */
export function contrastRatio(one, other) {
  const l1 = relativeLuminance(hexToRgb(one));
  const l2 = relativeLuminance(hexToRgb(other));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Parses `@theme static` colour tokens, `[data-accent='...']` overrides, and tinted-surface
 * control-edge overrides from `apps/web/src/styles.css`.
 *
 * @param {string} cssSource
 * @returns {{
 *   tokens: Record<string, string>;
 *   accents: Record<'green' | 'blue' | 'purple' | 'yellow', { accent: string; tint: string; ink: string }>;
 *   tintedBorderHex: string;
 *   tintedBorders: Record<string, string>;
 * }}
 */
export function parseThemeColors(cssSource) {
  /** @type {Record<string, string>} */
  const raw = {};
  const themeMatch = /@theme static\s*\{([\s\S]*?)\n\}/.exec(cssSource);
  if (!themeMatch?.[1]) {
    throw new Error('Could not find `@theme static` block in styles.css');
  }
  for (const match of themeMatch[1].matchAll(/(--color-[a-z-]+)\s*:\s*([^;]+);/g)) {
    const name = match[1];
    const value = match[2]?.trim();
    if (name && value) raw[name] = value;
  }

  /** @param {string} value */
  const resolve = (value) => {
    let current = value.trim();
    for (let depth = 0; depth < 6; depth += 1) {
      const ref = /^var\((--color-[a-z-]+)\)$/.exec(current);
      if (!ref?.[1]) break;
      const next = raw[ref[1]];
      if (!next) throw new Error(`Unknown CSS token reference ${ref[1]}`);
      current = next;
    }
    return current;
  };

  /** @type {Record<string, string>} */
  const tokens = {};
  for (const [key, value] of Object.entries(raw)) {
    tokens[key] = resolve(value);
  }

  /**
   * @param {'blue' | 'purple' | 'yellow'} name
   */
  const readAccentBlock = (name) => {
    const block = new RegExp(`\\[data-accent='${name}'\\]\\s*\\{([\\s\\S]*?)\\}`).exec(cssSource);
    if (!block?.[1]) {
      throw new Error(`Missing [data-accent='${name}'] block in styles.css`);
    }
    /** @type {Record<string, string>} */
    const overrides = {};
    for (const match of block[1].matchAll(/(--color-[a-z-]+)\s*:\s*([^;]+);/g)) {
      if (match[1] && match[2]) overrides[match[1]] = resolve(match[2]);
    }
    return {
      accent: overrides['--color-accent'] ?? tokens['--color-accent'] ?? '',
      tint: overrides['--color-accent-tint'] ?? tokens['--color-accent-tint'] ?? '',
      ink: overrides['--color-accent-ink'] ?? tokens['--color-accent-ink'] ?? '',
    };
  };

  const accents = {
    green: {
      accent: tokens['--color-accent'] ?? '',
      tint: tokens['--color-accent-tint'] ?? '',
      ink: tokens['--color-accent-ink'] ?? '',
    },
    blue: readAccentBlock('blue'),
    purple: readAccentBlock('purple'),
    yellow: readAccentBlock('yellow'),
  };

  const defaultBorderHex = tokens['--color-line-strong'] ?? '';
  /** @type {Record<string, string>} */
  const tintedBorders = {};
  for (const match of cssSource.matchAll(
    /:is\(([^)]+)\)\s*\{[^}]*--color-line-strong\s*:\s*([^;]+);/gs,
  )) {
    const selectorList = match[1] ?? '';
    const borderValue = match[2];
    if (!borderValue) continue;
    const resolved = resolve(borderValue);
    for (const cls of selectorList.matchAll(/\.(bg-[a-z-]+-tint)\b/g)) {
      if (cls[1]) tintedBorders[cls[1]] = resolved;
    }
  }
  const tintedBorderHex = tintedBorders['bg-accent-tint'] ?? defaultBorderHex;

  return { tokens, accents, tintedBorderHex, tintedBorders };
}

/**
 * Evaluates every foreground/background token pair used in nucleate.app against WCAG 2.2 AA
 * (`>= 4.5:1` for normal text, `>= 3.0:1` for non-text UI boundaries and focus rings).
 *
 * @param {string} cssSource
 * @returns {Array<{ label: string; fg: string; bg: string; ratio: number; minimum: number; pass: boolean }>}
 */
export function evaluatePaletteContrast(cssSource) {
  const { tokens, accents, tintedBorders } = parseThemeColors(cssSource);
  const c = (/** @type {string} */ name) => {
    const value = tokens[name];
    if (!value) throw new Error(`Missing token ${name}`);
    return value;
  };
  const borderOnTint = (/** @type {string} */ className) =>
    tintedBorders[className] ?? c('--color-line-strong');

  /** @type {Array<{ label: string; fg: string; bg: string; minimum: number }>} */
  const checks = [
    // Core neutral surfaces and text
    { label: 'ink on surface', fg: c('--color-ink'), bg: c('--color-surface'), minimum: 4.5 },
    { label: 'ink on canvas', fg: c('--color-ink'), bg: c('--color-canvas'), minimum: 4.5 },
    { label: 'ink on line (tag)', fg: c('--color-ink'), bg: c('--color-line'), minimum: 4.5 },
    {
      label: 'ink-soft on surface',
      fg: c('--color-ink-soft'),
      bg: c('--color-surface'),
      minimum: 4.5,
    },
    {
      label: 'ink-soft on canvas',
      fg: c('--color-ink-soft'),
      bg: c('--color-canvas'),
      minimum: 4.5,
    },
    {
      label: 'ink-soft on line (disabled primary)',
      fg: c('--color-ink-soft'),
      bg: c('--color-line'),
      minimum: 4.5,
    },
    {
      label: 'surface on ink (primary button / selected chip)',
      fg: c('--color-surface'),
      bg: c('--color-ink'),
      minimum: 4.5,
    },
    {
      label: 'surface on ink-hover (hovered primary)',
      fg: c('--color-surface'),
      bg: c('--color-ink-hover'),
      minimum: 4.5,
    },
    {
      label: 'surface on ink-soft (pressed primary)',
      fg: c('--color-surface'),
      bg: c('--color-ink-soft'),
      minimum: 4.5,
    },
    // Toast Undo (brand green on black)
    {
      label: 'green on ink (toast undo)',
      fg: c('--color-green'),
      bg: c('--color-ink'),
      minimum: 4.5,
    },
    // Red error tokens
    {
      label: 'red-ink on surface',
      fg: c('--color-red-ink'),
      bg: c('--color-surface'),
      minimum: 4.5,
    },
    {
      label: 'red-ink on canvas',
      fg: c('--color-red-ink'),
      bg: c('--color-canvas'),
      minimum: 4.5,
    },
    {
      label: 'red-ink on red-tint',
      fg: c('--color-red-ink'),
      bg: c('--color-red-tint'),
      minimum: 4.5,
    },
    { label: 'ink on red-tint', fg: c('--color-ink'), bg: c('--color-red-tint'), minimum: 4.5 },
    {
      label: 'ink-soft on red-tint',
      fg: c('--color-ink-soft'),
      bg: c('--color-red-tint'),
      minimum: 4.5,
    },
    {
      label: 'ink on red (solid fill)',
      fg: c('--color-ink'),
      bg: c('--color-red'),
      minimum: 4.5,
    },
    // Non-text UI boundaries (fields, secondary buttons, chips) and focus rings
    {
      label: 'line-strong border on surface',
      fg: c('--color-line-strong'),
      bg: c('--color-surface'),
      minimum: 3.0,
    },
    {
      label: 'line-strong border on canvas',
      fg: c('--color-line-strong'),
      bg: c('--color-canvas'),
      minimum: 3.0,
    },
    {
      label: 'control border on .bg-red-tint',
      fg: borderOnTint('bg-red-tint'),
      bg: c('--color-red-tint'),
      minimum: 3.0,
    },
    {
      label: 'focus ring (ink) on surface',
      fg: c('--color-ink'),
      bg: c('--color-surface'),
      minimum: 3.0,
    },
    {
      label: 'focus ring (surface) on ink',
      fg: c('--color-surface'),
      bg: c('--color-ink'),
      minimum: 3.0,
    },
  ];

  for (const [name, pair] of Object.entries(accents)) {
    checks.push(
      {
        label: `${name}: accent-ink on accent-tint`,
        fg: pair.ink,
        bg: pair.tint,
        minimum: 4.5,
      },
      {
        label: `${name}: accent-ink on surface`,
        fg: pair.ink,
        bg: c('--color-surface'),
        minimum: 4.5,
      },
      {
        label: `${name}: accent-ink on canvas`,
        fg: pair.ink,
        bg: c('--color-canvas'),
        minimum: 4.5,
      },
      {
        label: `${name}: ink on accent-tint`,
        fg: c('--color-ink'),
        bg: pair.tint,
        minimum: 4.5,
      },
      {
        label: `${name}: ink-soft on accent-tint`,
        fg: c('--color-ink-soft'),
        bg: pair.tint,
        minimum: 4.5,
      },
      {
        label: `${name}: ink on solid accent fill`,
        fg: c('--color-ink'),
        bg: pair.accent,
        minimum: 4.5,
      },
      {
        label: `${name}: control border on .bg-accent-tint`,
        fg: borderOnTint('bg-accent-tint'),
        bg: pair.tint,
        minimum: 3.0,
      },
      {
        label: `${name}: control border on .bg-${name}-tint`,
        fg: borderOnTint(`bg-${name}-tint`),
        bg: pair.tint,
        minimum: 3.0,
      },
      {
        label: `${name}: focus ring (ink) on accent-tint`,
        fg: c('--color-ink'),
        bg: pair.tint,
        minimum: 3.0,
      },
    );
  }

  return checks.map((check) => {
    const ratio = contrastRatio(check.fg, check.bg);
    return { ...check, ratio, pass: ratio >= check.minimum };
  });
}
