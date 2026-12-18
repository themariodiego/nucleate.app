import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { preview, production, productionAccount } from './published.mjs';

// The preview has one address (`demo.nucleate.app`) and production has its own (`dk.nucleate.app`,
// answer A25). `apps/worker/wrangler.jsonc` routes each environment strictly to its own address,
// and `scripts/lib/builds.mjs` continues to refuse any preview build that names `dk.nucleate.app`.

const repository = fileURLToPath(new URL('../..', import.meta.url));
const hostOf = (/** @type {string} */ address) => new URL(address).host;
/** @param {string} file a file of the repository, named from its root */
const textOf = (file) => readFileSync(join(repository, file), 'utf8');

test('the preview is at demo.nucleate.app and production is at dk.nucleate.app', () => {
  expect(preview).toBe('https://demo.nucleate.app');
  expect(production).toBe('https://dk.nucleate.app');
});

test('the Worker’s configuration routes preview and production each to its one address and no other', () => {
  const wrangler = textOf('apps/worker/wrangler.jsonc');
  const patterns = Array.from(
    wrangler.matchAll(/"pattern":\s*"([^"]*)"/g),
    ([, pattern]) => pattern,
  );
  expect(patterns).toEqual([hostOf(preview), hostOf(production)]);
  // Preview block never mentions production's host.
  const [, previewBlock = ''] = /"preview":\s*\{([\s\S]*?)\n {4}\},/.exec(wrangler) ?? [];
  expect(previewBlock).toContain(`"pattern": "${hostOf(preview)}"`);
  expect(previewBlock).not.toContain(hostOf(production));
  // Production block never mentions preview's host and matches productionAccount.
  const [, prodBlock = ''] = /"production":\s*\{([\s\S]*?)\n {4}\},/.exec(wrangler) ?? [];
  expect(prodBlock).toContain(`"pattern": "${hostOf(production)}"`);
  expect(prodBlock).toContain(`"account_id": "${productionAccount}"`);
  expect(prodBlock).not.toContain(hostOf(preview));
});

test('preview deploy scripts and workflow never mention production’s address', () => {
  for (const file of [
    'scripts/deploy-preview.mjs',
    'scripts/build-preview.mjs',
    '.github/workflows/preview.yml',
  ]) {
    expect(textOf(file), file).not.toContain(hostOf(production));
  }
});
