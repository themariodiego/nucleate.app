import { defineConfig, devices } from '@playwright/test';
import { appOrigin } from './scripts/lib/local-settings.mjs';
import { phone } from './scripts/lib/screens.mjs';

const origin = appOrigin();
const desktop = devices['Desktop Chrome'];
const frame = { width: 1280, height: 720 };
// A run that a test starts itself (story 1.3 runs the smoke test from its own spec) names a folder
// of its own, so that it does not clear the results of the run it was started from.
const output = process.env.E2E_OUTPUT ?? 'test-results';

export default defineConfig({
  testDir: 'e2e',
  outputDir: output,
  forbidOnly: Boolean(process.env.CI),
  reporter: [
    ['list'],
    ['json', { outputFile: `${output}/results.json` }],
    ['./e2e/support/mp4-copies.ts'],
  ],
  use: { baseURL: origin, trace: 'retain-on-failure' },
  // The suite runs against the one address `pnpm dev` serves the app and the Worker on.
  webServer: { command: 'pnpm dev', url: `${origin}/api/health`, reuseExistingServer: true },
  projects: [
    // Fast, for the factory loop.
    { name: 'verify', use: desktop },
    // The smoke test, and any test tagged `@phone`, on a phone-sized screen. It leaves a picture
    // of the screen each test ended on.
    { name: 'phone', grep: /@phone/, use: { ...phone, screenshot: 'on' } },
    // The same tests for a viewer: a 1280 by 720 video each, with a title card, a caption for each
    // step and a rest on every result (e2e/support/evidence.ts), and an MP4 copy for phones.
    { name: 'evidence', use: { ...desktop, viewport: frame, video: { mode: 'on', size: frame } } },
  ],
});
