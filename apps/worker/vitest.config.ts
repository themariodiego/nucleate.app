import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineProject } from 'vitest/config';

export default defineProject({
  plugins: [
    cloudflareTest(async () => ({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          // The tests run the Worker as the local app has it. Nothing a deploy can carry says so.
          ENVIRONMENT: 'local',
          SEED_TOKEN: 'seed-token-for-tests-0123456789abcdef',
          OPERATOR_TOKEN: 'operator-token-for-tests-0123456789abcdef',
          DIRECTORY_MIGRATIONS: await readD1Migrations(
            `${import.meta.dirname}/migrations/directory`,
          ),
        },
      },
    })),
  ],
  // And with the demo routes, as the local app is built.
  define: { __LOCAL_OR_PREVIEW__: 'true' },
  test: { name: 'worker', setupFiles: ['./src/test-setup.ts'] },
});
