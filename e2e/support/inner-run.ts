import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import type { JSONReport } from '@playwright/test/reporter';
import { run } from './evidence';

/**
 * A tag for a test that only another test runs: one that exists to be filmed and have its video
 * read, or to fail on purpose. A run that a person or a workflow starts leaves it out
 * (playwright.config.ts), so no later story's loop spends time on it.
 */
export const inner = { tag: '@inner' };

/**
 * Runs tests with one of the project's commands, as a builder would, and reads what the run wrote
 * down about them: one entry for each test on each size of screen it ran on. The run is expected to
 * end with `exitCode`: 0 when its tests pass, 1 when one fails.
 */
export async function runTests(
  page: Page,
  script: 'e2e' | 'e2e:evidence',
  output: string,
  which: string[],
  exitCode = 0,
  env: NodeJS.ProcessEnv = {},
) {
  const command = ['pnpm', script, ...which] as const;
  // The run gets a folder of its own, or it would clear the results of the run this test is part
  // of. Having one is also what lets it run the tests tagged `@inner`.
  const ended = await run(page, command, { env: { ...env, E2E_OUTPUT: output } });
  expect(ended.exitCode, command.join(' ')).toBe(exitCode);
  const report = JSON.parse(await readFile(join(output, 'results.json'), 'utf8')) as JSONReport;
  return report.suites
    .flatMap((file) => file.specs)
    .flatMap(({ title, tests }) => tests.map((test) => ({ title, ...test })))
    .flatMap(({ title, projectName, results }) =>
      results.slice(0, 1).map((result) => ({ title, project: projectName, ...result })),
    );
}
