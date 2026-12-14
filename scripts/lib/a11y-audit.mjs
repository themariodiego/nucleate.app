import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Extracts every user-facing route pattern registered in `apps/web/src/app.tsx`, expanding
 * `/$chapter/$place` using the canonical `places` tuple from `apps/web/src/shell/navigation.tsx`.
 * Redirect-only routes (`chapterHome` at `/$chapter/`) are omitted because they immediately redirect
 * to `/$chapter/home`.
 *
 * @param {string} appSource
 * @param {string} navigationSource
 * @returns {string[]}
 */
export function extractAppRoutes(appSource, navigationSource) {
  const placesMatch = /export const places\s*=\s*\[([^\]]+)\]\s*as const/.exec(navigationSource);
  if (!placesMatch?.[1]) {
    throw new Error('Could not find `export const places = [...] as const` in navigation.tsx');
  }
  const places = Array.from(placesMatch[1].matchAll(/'([^']+)'/g), ([, name = '']) => name).filter(
    Boolean,
  );

  /** @type {Set<string>} */
  const routes = new Set();
  const routePattern =
    /createRoute\(\{\s*getParentRoute:\s*\(\)\s*=>\s*(root|chapter),\s*path:\s*'([^']+)'/gs;
  for (const match of appSource.matchAll(routePattern)) {
    const parent = match[1];
    const path = match[2] ?? '';
    if (parent === 'root') {
      if (path === '$chapter') continue;
      routes.add(path === '/' ? '/' : `/${path}`);
    } else if (parent === 'chapter') {
      if (path === '/') continue; // Redirects to /$chapter/home
      if (path === '$place') {
        for (const place of places) routes.add(`/$chapter/${place}`);
      } else {
        routes.add(`/$chapter/${path}`);
      }
    }
  }
  return Array.from(routes).sort();
}

/**
 * Extracts every route pattern listed in `e2e/na-80.spec.ts` (`route: '...'` entries inside the
 * spec's route inventory).
 *
 * @param {string} specSource
 * @returns {string[]}
 */
export function extractCoveredRoutes(specSource) {
  const blockMatch = /export const auditedRoutes\s*=\s*\[([\s\S]*?)\]\s*as const/.exec(specSource);
  if (!blockMatch?.[1]) {
    throw new Error(
      'Could not find `export const auditedRoutes = [...] as const` in na-80.spec.ts',
    );
  }
  const routes = Array.from(blockMatch[1].matchAll(/'([^']+)'/g), ([, route = '']) => route).filter(
    Boolean,
  );
  return Array.from(new Set(routes)).sort();
}

/**
 * Compares the routes registered in `app.tsx` with those covered by `e2e/na-80.spec.ts`.
 *
 * @param {string} appSource
 * @param {string} navigationSource
 * @param {string} specSource
 * @returns {{ appRoutes: string[]; coveredRoutes: string[]; missing: string[]; extra: string[] }}
 */
export function compareRouteCoverage(appSource, navigationSource, specSource) {
  const appRoutes = extractAppRoutes(appSource, navigationSource);
  const coveredRoutes = extractCoveredRoutes(specSource);
  const coveredSet = new Set(coveredRoutes);
  const appSet = new Set(appRoutes);
  return {
    appRoutes,
    coveredRoutes,
    missing: appRoutes.filter((route) => !coveredSet.has(route)),
    extra: coveredRoutes.filter((route) => !appSet.has(route)),
  };
}

/**
 * Recursively collects source files matching `pattern` under `dir`, skipping test files.
 *
 * @param {string} dir
 * @param {RegExp} pattern
 * @param {string} [rootDir]
 * @returns {Array<{ file: string; source: string }>}
 */
export function collectWebSources(dir, pattern = /\.tsx$/, rootDir = dir) {
  /** @type {Array<{ file: string; source: string }>} */
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectWebSources(full, pattern, rootDir));
    } else if (pattern.test(entry.name) && !entry.name.includes('.test.')) {
      results.push({
        file: relative(rootDir, full).replaceAll('\\', '/'),
        source: readFileSync(full, 'utf8'),
      });
    }
  }
  return results;
}

/**
 * Strips block and line comments from JSX/TSX source so documentation mentions like `<img>` do not
 * trigger false positives in static tag checks.
 *
 * @param {string} source
 * @returns {string}
 */
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
}

/**
 * Static WCAG 2.2 AA hygiene audit across `apps/web/src/` TSX files.
 *
 * @param {Array<{ file: string; source: string }>} files
 * @returns {{
 *   nonInteractiveClicks: string[];
 *   positiveTabIndex: string[];
 *   imagesMissingAlt: string[];
 *   unlabelledSvgs: string[];
 *   lowContrastLightText: string[];
 * }}
 */
export function auditStaticAccessibility(files) {
  /** @type {string[]} */
  const nonInteractiveClicks = [];
  /** @type {string[]} */
  const positiveTabIndex = [];
  /** @type {string[]} */
  const imagesMissingAlt = [];
  /** @type {string[]} */
  const unlabelledSvgs = [];
  /** @type {string[]} */
  const lowContrastLightText = [];

  for (const { file, source } of files) {
    const clean = stripComments(source);
    const nonInteractiveTag =
      /<(div|span|li|p|section|article|tr|td|header|footer|aside|main|nav)\b[^>]*\bonClick=/gs;
    for (const match of clean.matchAll(nonInteractiveTag)) {
      nonInteractiveClicks.push(`${file}: <${match[1] ?? 'element'}> with onClick`);
    }

    for (const match of clean.matchAll(/\btabIndex=\{?\s*([1-9]\d*)\s*\}?/g)) {
      positiveTabIndex.push(`${file}: tabIndex=${match[1] ?? ''}`);
    }

    for (const match of clean.matchAll(/<img\b[^>]*>/gs)) {
      if (!/\balt=/.test(match[0])) {
        imagesMissingAlt.push(`${file}: ${match[0].replace(/\s+/g, ' ').slice(0, 80)}`);
      }
    }

    for (const match of clean.matchAll(/<svg\b[^>]*>/gs)) {
      if (!/\b(aria-hidden|aria-label|aria-labelledby|role)=/.test(match[0])) {
        unlabelledSvgs.push(`${file}: ${match[0].replace(/\s+/g, ' ').slice(0, 80)}`);
      }
    }

    for (const match of clean.matchAll(
      /\btext-(yellow-ink|green|blue|purple|yellow|red|line|line-strong)(?![-\w])/g,
    )) {
      lowContrastLightText.push(`${file}: ${match[0]}`);
    }
  }

  return {
    nonInteractiveClicks,
    positiveTabIndex,
    imagesMissingAlt,
    unlabelledSvgs,
    lowContrastLightText,
  };
}
