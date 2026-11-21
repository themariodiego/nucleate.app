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
          ],
        },
      },
    ],
  },
});
