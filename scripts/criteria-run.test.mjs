import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

// A test tagged `@inner` is left out of every run that a person or a workflow starts
// (playwright.config.ts). That is for tests which only another test runs. A test named for an
// acceptance criterion that carried the tag would never run, and nothing would be red.
const exec = promisify(execFile);
const checkout = fileURLToPath(new URL('..', import.meta.url));
const playwright = fileURLToPath(new URL('../node_modules/.bin/playwright', import.meta.url));

/**
 * @typedef {{ title: string, file: string }} Spec
 * @typedef {{ specs?: Spec[], suites?: Suite[] }} Suite
 */

/** @param {Suite} suite @returns {Spec[]} every test in a suite and in the suites inside it */
const specsIn = ({ specs = [], suites = [] }) => [...specs, ...suites.flatMap(specsIn)];

/**
 * The tests named for an acceptance criterion, `AC<n>: …`, that Playwright would run in the fast
 * project: an ordinary run's, or with `E2E_OUTPUT`, those of a run that a test starts, which
 * leaves no test out.
 * @param {{ E2E_OUTPUT?: string }} [started]
 */
async function criteria(started = {}) {
  const env = { ...process.env, ...started };
  if (!started.E2E_OUTPUT) delete env.E2E_OUTPUT;
  const asked = ['test', '--project=verify', '--list', '--reporter=json'];
  const { stdout } = await exec(playwright, asked, { cwd: checkout, env, maxBuffer: 2 ** 24 });
  /** @type {unknown} */
  const listed = JSON.parse(stdout);
  return specsIn(/** @type {Suite} */ (listed))
    .filter(({ title }) => /^AC\d+: /.test(title))
    .map(({ file, title }) => `${file} › ${title}`)
    .sort();
}

it('every test named for an acceptance criterion runs in an ordinary run', async () => {
  const all = await criteria({ E2E_OUTPUT: 'a-run-that-a-test-started' });
  expect(all.length, 'The tests named AC<n> that Playwright knows').toBeGreaterThan(10);
  expect(await criteria(), 'Those an ordinary run does not leave out').toEqual(all);
}, 60_000);
