import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { expect, type Locator, type Page } from '@playwright/test';
import { build } from '../scripts/lib/builds.mjs';
import { appOrigin } from '../scripts/lib/local-settings.mjs';
import {
  formatBundleReport,
  measureClientBundle,
  midRangePhoneProfile,
  runtimeBudgets,
  sizeBudgets,
} from '../scripts/lib/perf-budget.mjs';
import { caption, closeUp, openEvidencePage, show, test } from './support/evidence';

// Story 12.7 (NA-81): Stay fast on a mid-range phone (NF4).
//
// AC1 measures Home, Board, and a task on a 390x844 phone viewport against the real production
// client bundle (`apps/web/dist/client/`) backed by the real local Worker API, under active
// Chromium CDP throttling (`Emulation.setCPUThrottlingRate` 4x + `Network.emulateNetworkConditions`
// fast 4G: 4 Mbps down, 750 Kbps up, 150 ms RTT). Serving the real gzipped production bundle avoids
// measuring Vite dev server's unbundled ESM/HMR module waterfall under 4G latency while still
// exercising every real network request, cookie, and Worker response.
//
// Tap response (< 100 ms) is measured in-browser as true event-to-next-paint latency:
// `performance.now() - clickEvent.timeStamp` once the target control's visible state attribute
// (`aria-selected` / `aria-pressed`) has committed and reached `requestAnimationFrame`.
//
// AC2 verifies every size budget from `docs/ENGINEERING.md` section 4 against the built client
// bundle (`shell <= 180 KB`, `css <= 25 KB`, `initial-transfer <= 210 KB`, every lazy route
// `<= 60 KB` gzip) and confirms live in Chromium that initial Home load only downloads the shell
// plus the active Home route — never unrelated lazy routes.
test.use({ serviceWorkers: 'allow' });

const clientDirUrl = new URL('../apps/web/dist/client/', import.meta.url);
const clientDirPath = fileURLToPath(clientDirUrl);

const mimeTypes: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

const compressible = new Set(['.html', '.js', '.css', '.svg', '.webmanifest', '.json']);

function ensureBuiltClient(): void {
  if (!existsSync(resolve(clientDirPath, 'index.html'))) {
    build();
  }
}

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
  }
  return Buffer.concat(chunks);
}

/**
 * Serves the real built client assets from `apps/web/dist/client/` with gzip compression on an
 * ephemeral `localhost` port (sharing the local session cookie with `appOrigin()`) and proxies
 * `/api/*` requests directly to the running local Worker.
 */
async function startBuiltAppServer(): Promise<{ origin: string; stop: () => Promise<void> }> {
  ensureBuiltClient();
  const apiOrigin = appOrigin();
  const gzipCache = new Map<string, Buffer>();

  const serveStatic = (req: IncomingMessage, res: ServerResponse, pathname: string) => {
    const relative = normalize(pathname.replace(/^\/+/, '')).replace(/^(\.\.(\/|\\|$))+/, '');
    let target = resolve(clientDirPath, relative);
    if (
      !target.startsWith(clientDirPath) ||
      !existsSync(target) ||
      !statSync(target).isFile() ||
      pathname === '/'
    ) {
      target = resolve(clientDirPath, 'index.html');
    }
    const ext = extname(target);
    const contentType = mimeTypes[ext] ?? 'application/octet-stream';
    const raw = readFileSync(target);
    const acceptsGzip = (req.headers['accept-encoding'] ?? '').includes('gzip');
    const isAsset = pathname.startsWith('/assets/');

    res.setHeader('Content-Type', contentType);
    res.setHeader(
      'Cache-Control',
      isAsset ? 'public, max-age=31536000, immutable' : 'no-cache, no-transform',
    );
    if (acceptsGzip && compressible.has(ext)) {
      let zipped = gzipCache.get(target);
      if (!zipped) {
        zipped = gzipSync(raw);
        gzipCache.set(target, zipped);
      }
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', String(zipped.length));
      res.end(zipped);
      return;
    }
    res.setHeader('Content-Length', String(raw.length));
    res.end(raw);
  };

  const proxyApi = async (req: IncomingMessage, res: ServerResponse, rawUrl: string) => {
    const method = req.method ?? 'GET';
    const headers: Record<string, string> = {};
    for (const name of ['cookie', 'accept', 'content-type', 'x-expected-member']) {
      const value = req.headers[name];
      if (typeof value === 'string') headers[name] = value;
    }
    if (req.headers.origin) headers.origin = apiOrigin;
    const body = method === 'GET' || method === 'HEAD' ? undefined : await readBody(req);
    const upstream = await fetch(`${apiOrigin}${rawUrl}`, {
      method,
      headers,
      ...(body && body.length > 0 ? { body: new Uint8Array(body) } : {}),
    });
    res.statusCode = upstream.status;
    for (const [key, value] of upstream.headers.entries()) {
      const lower = key.toLowerCase();
      if (
        lower === 'content-encoding' ||
        lower === 'content-length' ||
        lower === 'transfer-encoding'
      )
        continue;
      res.setHeader(key, value);
    }
    const payload = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Length', String(payload.length));
    res.end(payload);
  };

  const server = createServer((req, res) => {
    const rawUrl = req.url ?? '/';
    const pathname = rawUrl.split('?', 1)[0] ?? '/';
    if (pathname.startsWith('/api/')) {
      void proxyApi(req, res, rawUrl).catch((error: unknown) => {
        res.statusCode = 502;
        res.end(String(error));
      });
      return;
    }
    serveStatic(req, res, pathname);
  });

  // WebSocket upgrades (/api/c/:chapter/live) are not needed for cold-load timing measurements;
  // closing them cleanly keeps `useLive` quiet without hanging sockets on teardown.
  server.on('upgrade', (_req, socket) => {
    socket.destroy();
  });

  await new Promise<void>((resolveListen, rejectListen) => {
    server.once('error', rejectListen);
    server.listen(0, '127.0.0.1', () => {
      resolveListen();
    });
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Could not determine built app server port.');
  }
  const origin = `http://localhost:${address.port}`;
  const stop = async () => {
    server.closeAllConnections();
    await new Promise<void>((resolveClose) => {
      server.close(() => {
        resolveClose();
      });
    });
  };
  return { origin, stop };
}

/**
 * Measures true event-to-next-paint tap latency (ms) inside the browser under active 4x CPU
 * throttling: captures Chromium's `event.timeStamp` on the click event, waits until the target's
 * visible state attribute has updated and reached `requestAnimationFrame`, and returns elapsed ms.
 */
async function measureTapToNextPaint(
  page: Page,
  target: Locator,
  attribute: 'aria-selected' | 'aria-pressed',
  expectedValue: string,
): Promise<number> {
  const handle = await target.elementHandle();
  try {
    const measured = page.evaluate(
      ([el, attr, expected]) =>
        new Promise<number>((resolve, reject) => {
          const timeout = window.setTimeout(() => {
            reject(new Error(`Tap target did not reach ${attr}="${expected}" in time.`));
          }, 5000);
          const onClick = (event: Event) => {
            const startedAt = event.timeStamp;
            const checkFrame = () => {
              if (el.getAttribute(attr) === expected) {
                window.clearTimeout(timeout);
                resolve(performance.now() - startedAt);
              } else {
                requestAnimationFrame(checkFrame);
              }
            };
            requestAnimationFrame(checkFrame);
          };
          el.addEventListener('click', onClick, { capture: true, once: true });
        }),
      [handle, attribute, expectedValue] as const,
    );
    await target.click();
    return await measured;
  } finally {
    await handle.dispose();
  }
}

test(
  'AC1: Home, Board and a task open in under two seconds on a mid-range phone on 4G, and respond to a tap within a tenth of a second',
  { tag: '@phone' },
  async ({ page, context, as }) => {
    await as('alpha.member1');
    await page.setViewportSize({ width: 390, height: 844 });

    // Record cumulative layout shift (CLS) and in-browser navigation-to-visible-paint latency
    // from first navigation (`performance.now()` starts at navigationStart) so Playwright's
    // `expect()` polling backoff intervals under 4x CPU throttling do not inflate the reading.
    await page.addInitScript(() => {
      const store = window as unknown as { __na81Cls?: number; __na81HomePaintMs?: number };
      store.__na81Cls = 0;
      if (typeof PerformanceObserver !== 'undefined') {
        const observer = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
            if (!shift.hadRecentInput && typeof shift.value === 'number') {
              store.__na81Cls = (store.__na81Cls ?? 0) + shift.value;
            }
          }
        });
        observer.observe({ type: 'layout-shift', buffered: true });
      }
      let scheduled = false;
      const mo = new MutationObserver(() => {
        checkHome();
      });
      const checkHome = () => {
        if (scheduled || store.__na81HomePaintMs !== undefined) {
          mo.disconnect();
          return;
        }
        const h1 = document.querySelector('h1');
        const bodyText = document.body.textContent;
        if (h1?.textContent.trim() === 'Home' && bodyText.includes('You are signed in as ')) {
          scheduled = true;
          mo.disconnect();
          requestAnimationFrame(() => {
            store.__na81HomePaintMs ??= performance.now();
            mo.disconnect();
          });
        }
      };
      document.addEventListener('DOMContentLoaded', () => {
        checkHome();
        if (!scheduled && store.__na81HomePaintMs === undefined) {
          mo.observe(document.body, { childList: true, subtree: true, characterData: true });
        }
      });
    });

    const served = await startBuiltAppServer();
    const cdp = await context.newCDPSession(page);
    let homeMs = 0;
    let boardMs = 0;
    let taskMs = 0;
    let tabTapMs = 0;
    let filterTapMs = 0;

    try {
      await cdp.send('Network.enable');
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
      await cdp.send('Network.emulateNetworkConditions', midRangePhoneProfile.network);
      await cdp.send('Emulation.setCPUThrottlingRate', {
        rate: midRangePhoneProfile.cpuThrottleRate,
      });

      await test.step('Home opens under 2s on 4G phone', async () => {
        await page.goto(`${served.origin}/alpha/home`, { waitUntil: 'domcontentloaded' });
        const heading = page.getByRole('heading', { name: 'Home', level: 1 });
        await expect(heading).toBeVisible();
        await expect(page.getByText(/You are signed in as /)).toBeVisible();
        const painted = await page.evaluate(
          () =>
            new Promise<number>((resolve) => {
              const store = window as unknown as { __na81HomePaintMs?: number };
              if (typeof store.__na81HomePaintMs === 'number') {
                resolve(store.__na81HomePaintMs);
                return;
              }
              requestAnimationFrame(() => {
                resolve(store.__na81HomePaintMs ?? performance.now());
              });
            }),
        );
        homeMs = Math.round(painted);
        expect(homeMs).toBeLessThan(runtimeBudgets.openMs);

        const cls = await page.evaluate(
          () => (window as unknown as { __na81Cls?: number }).__na81Cls ?? 0,
        );
        expect(cls).toBeLessThan(runtimeBudgets.cls);

        await expect(closeUp(heading)).toBeVisible();
        await caption(page, `Home opened in ${homeMs} ms on 4G`, 'bottom');
      });

      await test.step('Board opens under 2s on 4G phone', async () => {
        const boardNav = page.getByRole('link', { name: 'Board', exact: true });
        const started = performance.now();
        await boardNav.click();
        await expect(page).toHaveURL(/\/alpha\/board$/);
        const firstTask = page.getByRole('main').getByRole('listitem').getByRole('link').first();
        await expect(page.getByRole('heading', { name: 'Board', level: 1 })).toBeVisible();
        await expect(firstTask).toBeVisible();
        boardMs = Math.round(performance.now() - started);
        expect(boardMs).toBeLessThan(runtimeBudgets.openMs);

        await expect(closeUp(firstTask)).toBeVisible();
        await caption(page, `Board opened in ${boardMs} ms on 4G`, 'bottom');
      });

      await test.step('Tap feedback responds under 100 ms', async () => {
        const inProgressTab = page.getByRole('tab', { name: /^In progress/ });
        await expect(inProgressTab).toBeVisible();
        tabTapMs = Math.round(
          await measureTapToNextPaint(page, inProgressTab, 'aria-selected', 'true'),
        );
        expect(tabTapMs).toBeLessThan(runtimeBudgets.tapResponseMs);

        const mineChip = page.getByRole('button', { name: 'Mine', exact: true });
        filterTapMs = Math.round(
          await measureTapToNextPaint(page, mineChip, 'aria-pressed', 'true'),
        );
        expect(filterTapMs).toBeLessThan(runtimeBudgets.tapResponseMs);

        // Reset filter and return to Open so the next step taps an open task.
        await mineChip.click();
        await expect(mineChip).toHaveAttribute('aria-pressed', 'false');
        await expect(closeUp(inProgressTab)).toHaveAttribute('aria-selected', 'true');
        await caption(page, `Tap response: ${tabTapMs} ms tab, ${filterTapMs} ms filter`, 'bottom');
      });

      await test.step('A task opens under 2s on 4G phone', async () => {
        const openTab = page.getByRole('tab', { name: /^Open/ });
        await openTab.click();
        await expect(openTab).toHaveAttribute('aria-selected', 'true');
        const firstTask = page.getByRole('main').getByRole('listitem').getByRole('link').first();
        const taskTitle = (await firstTask.innerText()).trim();

        const started = performance.now();
        await firstTask.click();
        await expect(page).toHaveURL(/\/alpha\/task\/[^/]+$/);
        const taskHeading = page.getByRole('heading', { name: taskTitle, level: 1 });
        await expect(taskHeading).toBeVisible();
        await expect(page.getByRole('group', { name: 'About this task' })).toBeVisible();
        taskMs = Math.round(performance.now() - started);
        expect(taskMs).toBeLessThan(runtimeBudgets.openMs);

        await expect(closeUp(taskHeading)).toBeVisible();
        await caption(page, `Task opened in ${taskMs} ms on 4G`, 'bottom');
      });
    } finally {
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => undefined);
      await cdp
        .send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 0,
          downloadThroughput: -1,
          uploadThroughput: -1,
        })
        .catch(() => undefined);
      await cdp.send('Network.setCacheDisabled', { cacheDisabled: false }).catch(() => undefined);
      await cdp.detach().catch(() => undefined);
      await served.stop();
    }
  },
);

test(
  'AC2: The first load is within the size budget in the engineering guide',
  { tag: '@phone' },
  async ({ page, as }) => {
    await as('alpha.member1');
    const served = await startBuiltAppServer();
    const fetchedAssets: string[] = [];

    try {
      const report = measureClientBundle(clientDirUrl);

      await test.step('Built bundle meets all size budgets', async () => {
        expect(report.errors).toEqual([]);
        expect(report.ok, formatBundleReport(report)).toBe(true);
        expect(report.shell.size).toBeLessThanOrEqual(sizeBudgets.shellJs);
        expect(report.css.size).toBeLessThanOrEqual(sizeBudgets.css);
        expect(report.initialTransfer.size).toBeLessThanOrEqual(sizeBudgets.initialTransfer);
        expect(report.routes.length).toBeGreaterThan(0);
        for (const route of report.routes) {
          expect(route.size, `${route.name} exceeds ${sizeBudgets.routeJs} KB`).toBeLessThanOrEqual(
            sizeBudgets.routeJs,
          );
        }

        await openEvidencePage(page, 'First-load size budgets (gzip)');
        const largest = report.largestRoute
          ? `${report.largestRoute.name}: ${report.largestRoute.size.toFixed(1)} KB / ${sizeBudgets.routeJs} KB`
          : 'none';
        await show(
          page,
          'Production build check',
          [
            `shell JS:  ${report.shell.size.toFixed(1)} KB / ${sizeBudgets.shellJs} KB`,
            `CSS:       ${report.css.size.toFixed(1)} KB / ${sizeBudgets.css} KB`,
            `transfer:  ${report.initialTransfer.size.toFixed(1)} KB / ${sizeBudgets.initialTransfer} KB`,
            `largest:   ${largest}`,
          ].join('\n'),
        );
      });

      await test.step('Initial load fetches only shell and Home', async () => {
        const onResponse = (response: { url: () => string; status: () => number }) => {
          const url = response.url();
          if (url.startsWith(`${served.origin}/assets/`) && url.endsWith('.js')) {
            fetchedAssets.push(url.slice(served.origin.length + 1));
          }
        };
        page.on('response', onResponse);
        try {
          await page.goto(`${served.origin}/alpha/home`, { waitUntil: 'domcontentloaded' });
          await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeVisible();
          await expect(page.getByText(/You are signed in as /)).toBeVisible();
          await expect(page.getByRole('heading', { name: 'Feed', level: 2 })).toBeVisible();
        } finally {
          page.off('response', onResponse);
        }

        // Initial load of Home must fetch the active Home chunk and never pull unrelated lazy routes.
        expect(fetchedAssets.some((file) => file.includes('/home-page-'))).toBe(true);
        const forbiddenOnHome = [
          'settings-screen',
          'partners-screen',
          'partner-detail-screen',
          'privacy-screen',
          'whats-new-screen',
          'command-palette',
          'board-screen',
          'task-screen',
          'playbook-screens',
          'feedback-screen',
          'import-screen',
        ];
        const unexpected = fetchedAssets.filter((file) =>
          forbiddenOnHome.some((route) => file.includes(route)),
        );
        expect(unexpected).toEqual([]);

        const homeHeading = page.getByRole('heading', { name: 'Home', level: 1 });
        await expect(closeUp(homeHeading)).toBeVisible();
        await caption(
          page,
          `Shell ${report.shell.size.toFixed(1)} KB; 0 unrelated routes loaded`,
          'bottom',
        );
      });
    } finally {
      await served.stop();
    }
  },
);
