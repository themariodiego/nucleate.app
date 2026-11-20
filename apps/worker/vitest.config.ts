import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineProject } from 'vitest/config';

export default defineProject({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          SEED_TOKEN: 'seed-token-for-tests',
          DIRECTORY_MIGRATIONS: await readD1Migrations(
            `${import.meta.dirname}/migrations/directory`,
          ),
        },
      },
    })),
  ],
  // The tests run the Worker as the local app has it: with the demo routes.
  define: { __LOCAL_OR_PREVIEW__: 'true' },
  test: { name: 'worker', setupFiles: ['./src/test-setup.ts'] },
});
