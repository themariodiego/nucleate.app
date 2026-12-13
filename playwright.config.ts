import { defineConfig, devices } from '@playwright/test';
import { appOrigin } from './scripts/lib/local-settings.mjs';
import { frame, phone } from './scripts/lib/screens.mjs';

const origin = appOrigin();
const desktop = devices['Desktop Chrome'];
// A run that a test starts itself (story 1.3 runs the smoke test from its own spec) names a folder
// of its own, so that it does not clear the results of the run it was started from.
const output = process.env.E2E_OUTPUT ?? 'test-results';
// A test tagged `@inner` exists for another test to run: to be filmed, or to fail on purpose. Only
// a run that a test started, which has a folder of its own, runs it (e2e/support/inner-run.ts).
const leftOut = process.env.E2E_OUTPUT ? [] : [/@inner/];
// A cloud session reaches the internet through a proxy only. Story 1.5's tests open the preview
// and the gallery in the browser; the app under test is on this machine and is asked directly.
const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;

export default defineConfig({
  testDir: 'e2e',
  outputDir: output,
  forbidOnly: Boolean(process.env.CI),
  grepInvert: leftOut,
  reporter: [['list'], ['json', { outputFile: `${output}/results.json` }]],
  // A test that fails leaves a trace and a picture of the screen it failed on. On GitHub the
  // workflow keeps both (.github/workflows/checks.yml).
  use: {
    baseURL: origin,
    // Chromium's service worker `clients.claim()` detaches `page.route()` interception mid-load
    // across network-mocking and delayed-module specs. PWA, offline, update, performance and pilot
    // specs explicitly opt in with `test.use({ serviceWorkers: 'allow' })`.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    ...(proxy && { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } }),
  },
  // The suite runs against the one address `pnpm dev` serves the app and the Worker on.
  webServer: { command: 'pnpm dev', url: `${origin}/api/health`, reuseExistingServer: true },
  projects: [
    // Fast, for the factory loop.
    { name: 'verify', use: desktop },
    // The smoke test, and any test tagged `@phone`, on a phone-sized screen. It leaves a picture
    // of the screen each test ended on.
    { name: 'phone', grep: /@phone/, use: { ...phone, screenshot: 'on' } },
    // The same tests for a viewer, at human pace. Each is filmed and cut into a 1280 by 720 video
    // with a title card and a caption for each step, as WebM and as MP4 for phones. The project's
    // name is what switches the filming on (e2e/support/evidence.ts). A trace takes no screenshots
    // here: the browser makes its pictures in one size for the trace and the film alike, and the
    // trace's size is too small for a film.
    // A recording plays one test at a time. It is made once for a story, and that it comes out
    // right matters more than how soon: with nothing beside it, a film gets its pictures when they
    // are drawn, and the cut that follows it has the machine to itself.
    {
      name: 'evidence',
      workers: 1,
      use: {
        ...desktop,
        viewport: frame,
        // One test asks for those screenshots, to see a film say why it has no picture of its own
        // (e2e/na-15.spec.ts).
        trace: {
          mode: 'retain-on-failure',
          screenshots: Boolean(process.env.E2E_TRACE_SCREENSHOTS),
        },
      },
    },
  ],
});
