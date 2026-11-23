import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      'apps/worker',
      {
        test: {
          name: 'node',
          include: [
            'scripts/**/*.test.mjs',
            'apps/gallery/**/*.test.mjs',
            'packages/shared/**/*.test.ts',
            // The web app's plain functions; its screens are tried in a browser (e2e/).
            'apps/web/src/**/*.test.ts',
          ],
        },
      },
    ],
  },
});
