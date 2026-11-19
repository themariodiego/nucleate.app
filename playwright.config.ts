import { defineConfig, devices } from '@playwright/test';
import { appOrigin } from './scripts/lib/local-settings.mjs';

const origin = appOrigin();
const desktop = devices['Desktop Chrome'];
const frame = { width: 1280, height: 720 };

export default defineConfig({
  testDir: 'e2e',
  forbidOnly: Boolean(process.env.CI),
  reporter: [['list'], ['json', { outputFile: 'test-results/results.json' }]],
  use: { baseURL: origin, trace: 'retain-on-failure' },
  // The suite runs against the one address `pnpm dev` serves the app and the Worker on.
  webServer: { command: 'pnpm dev', url: `${origin}/api/health`, reuseExistingServer: true },
  projects: [
    // Fast, for the factory loop.
    { name: 'verify', use: desktop },
    // The same tests with a video each, for QA. Story 1.3 adds human pace, a title card and captions.
    { name: 'evidence', use: { ...desktop, viewport: frame, video: { mode: 'on', size: frame } } },
  ],
});
