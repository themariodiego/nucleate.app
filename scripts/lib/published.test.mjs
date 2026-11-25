import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { preview, previewBefore } from './published.mjs';

// The preview has one address, and one module says it: published.mjs. Two files say it again
// because nothing lets them read it, and each is held to it: the Worker's configuration, here and
// by the build's own refusal (builds.mjs), and the workflow (scripts/workflows.test.mjs).
//
// The address moved once, on 24 November 2026, from `dk.nucleate.app` to `demo.nucleate.app`
// (answer A25). The old one is kept for the pilot's real members, so nothing that runs may send
// the preview there again. `previewBefore`, and what is asked of it here, go in the change of
// Epic 12 that puts production there; the build's refusal of that address stays.

const repository = fileURLToPath(new URL('../..', import.meta.url));
const hostOf = (/** @type {string} */ address) => new URL(address).host;
/** @param {string} file a file of the repository, named from its root */
const textOf = (file) => readFileSync(join(repository, file), 'utf8');

/** Every file git keeps under the folders whose files run: the app, the scripts, the specs, the workflows. */
const filesThatRun = () =>
  execFileSync('git', ['ls-files', '-z', '--', 'apps', 'packages', 'scripts', 'e2e', '.github'], {
    cwd: repository,
    encoding: 'utf8',
  })
    .split('\0')
    .filter(Boolean);

test('the preview is at demo.nucleate.app, and was at dk.nucleate.app', () => {
  expect(preview).toBe('https://demo.nucleate.app');
  expect(previewBefore).toBe('https://dk.nucleate.app');
});

test('the Worker’s configuration routes the preview to its one address and to no other', () => {
  const patterns = Array.from(
    textOf('apps/worker/wrangler.jsonc').matchAll(/"pattern":\s*"([^"]*)"/g),
    ([, pattern]) => pattern,
  );
  expect(patterns).toEqual([hostOf(preview)]);
});

test('nothing that runs names the address the preview had before, but what says it was and what refuses it', () => {
  const files = filesThatRun();
  // The folders are the ones that exist: a list that found nothing would hold nothing.
  expect(files.length).toBeGreaterThan(100);
  const naming = files.filter((file) => textOf(file).includes(hostOf(previewBefore)));
  expect(naming).toEqual([
    // A build that names it is refused, alone and beside the preview's own.
    'scripts/lib/builds.test.mjs',
    // The one place that says where the preview was, for the deploy's look at that address.
    'scripts/lib/published.mjs',
    'scripts/lib/published.test.mjs',
  ]);
});
