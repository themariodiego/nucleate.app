import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

/**
 * Compressed transfer size budgets (KiB) matching `docs/ENGINEERING.md`, section 4.
 * Shell JS and route JS budgets come directly from the engineering guide; CSS and total initial
 * transfer keep the first load bounded as a whole.
 */
export const sizeBudgets = {
  shellJs: 180,
  routeJs: 60,
  css: 25,
  initialTransfer: 210,
};

/**
 * Runtime performance budgets on a mid-range phone (4x CPU slowdown, 4G) matching
 * `docs/ENGINEERING.md`, section 4.
 */
export const runtimeBudgets = {
  openMs: 2000,
  tapResponseMs: 100,
  cls: 0.05,
  apiP95Ms: 150,
};

/**
 * Standard Chromium CDP mid-range phone throttling profile (4x CPU slowdown, fast 4G: 4 Mbps down,
 * 750 Kbps up, 150 ms RTT), matching `docs/ENGINEERING.md`, section 4.
 */
export const midRangePhoneProfile = {
  cpuThrottleRate: 4,
  network: {
    offline: false,
    latency: 150,
    downloadThroughput: (4 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
    connectionType: /** @type {const} */ ('cellular4g'),
  },
};

/**
 * Extracts deduplicated initial JS (`<script>` and `<link rel="modulepreload">`) and CSS
 * (`<link rel="stylesheet">`) asset paths referenced by the built `index.html`.
 * @param {string} html
 * @returns {{ js: string[], css: string[] }}
 */
export function parseInitialAssets(html) {
  /** @type {Set<string>} */
  const js = new Set();
  /** @type {Set<string>} */
  const css = new Set();
  for (const [, file] of html.matchAll(/\b(?:src|href)="\/(assets\/[^"]+\.js)"/g)) {
    if (file) js.add(file);
  }
  for (const [, file] of html.matchAll(/\bhref="\/(assets\/[^"]+\.css)"/g)) {
    if (file) css.add(file);
  }
  return { js: [...js], css: [...css] };
}

/**
 * Compressed (gzip) size in KiB of a single buffer.
 * @param {Buffer | string} content
 */
export const gzipKiB = (content) => gzipSync(content).length / 1024;

/**
 * @typedef {{ name: string, size: number, budget: number, ok: boolean }} BudgetCheck
 * @typedef {{
 *   ok: boolean,
 *   shell: { files: string[], size: number, budget: number },
 *   css: { files: string[], size: number, budget: number },
 *   html: { size: number },
 *   initialTransfer: { size: number, budget: number },
 *   routes: { name: string, size: number, budget: number, ok: boolean }[],
 *   largestRoute: { name: string, size: number } | null,
 *   checks: BudgetCheck[],
 *   errors: string[],
 * }} BundleReport
 */

/**
 * Measures the built web client directory against every first-load and per-route size budget.
 * Fails if `index.html` references no shell scripts so a broken build cannot pass silently.
 * @param {URL} clientDir URL pointing to `apps/web/dist/client/` (trailing slash).
 * @param {typeof sizeBudgets} [budgets]
 * @returns {BundleReport}
 */
export function measureClientBundle(clientDir, budgets = sizeBudgets) {
  const html = readFileSync(new URL('index.html', clientDir), 'utf8');
  const initial = parseInitialAssets(html);

  /** @param {string[]} files */
  const sumGzip = (files) =>
    files.reduce((sum, file) => sum + gzipKiB(readFileSync(new URL(file, clientDir))), 0);

  const htmlSize = gzipKiB(html);
  const shellSize = sumGzip(initial.js);
  const cssSize = sumGzip(initial.css);
  const initialTransferSize = htmlSize + shellSize + cssSize;

  const assetFiles = readdirSync(new URL('assets/', clientDir))
    .map((file) => `assets/${file}`)
    .sort();
  const routes = assetFiles
    .filter((file) => file.endsWith('.js') && !initial.js.includes(file))
    .map((file) => {
      const size = gzipKiB(readFileSync(new URL(file, clientDir)));
      return { name: file, size, budget: budgets.routeJs, ok: size <= budgets.routeJs };
    });

  /** @type {{ name: string, size: number } | null} */
  let largestRoute = null;
  for (const route of routes) {
    if (!largestRoute || route.size > largestRoute.size) {
      largestRoute = { name: route.name, size: route.size };
    }
  }

  /** @type {string[]} */
  const errors = [];
  if (initial.js.length === 0) {
    errors.push('index.html references no initial JS assets');
  }
  if (initial.css.length === 0) {
    errors.push('index.html references no initial CSS assets');
  }

  /** @type {BudgetCheck[]} */
  const checks = [
    { name: 'shell', size: shellSize, budget: budgets.shellJs, ok: shellSize <= budgets.shellJs },
    { name: 'css', size: cssSize, budget: budgets.css, ok: cssSize <= budgets.css },
    {
      name: 'initial-transfer',
      size: initialTransferSize,
      budget: budgets.initialTransfer,
      ok: initialTransferSize <= budgets.initialTransfer,
    },
    ...routes,
  ];

  const ok = errors.length === 0 && checks.every((check) => check.ok);
  return {
    ok,
    shell: { files: initial.js, size: shellSize, budget: budgets.shellJs },
    css: { files: initial.css, size: cssSize, budget: budgets.css },
    html: { size: htmlSize },
    initialTransfer: { size: initialTransferSize, budget: budgets.initialTransfer },
    routes,
    largestRoute,
    checks,
    errors,
  };
}

/**
 * Formats a bundle budget report as human-readable lines for terminal and evidence output.
 * @param {BundleReport} report
 */
export function formatBundleReport(report) {
  const lines = report.errors.map((error) => `  error    ${error}`);
  for (const { name, size, budget, ok } of report.checks) {
    const verdict = ok ? 'ok     ' : 'too big';
    lines.push(`  ${verdict}  ${name}: ${size.toFixed(1)} KB of ${budget} KB`);
  }
  return `${lines.join('\n')}\n`;
}
