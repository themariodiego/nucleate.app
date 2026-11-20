import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// What GitHub runs for this repository, read as text: these tests hold what must stay true of a
// workflow file whoever changes it. Whether GitHub runs the workflows is asked of GitHub itself,
// in e2e/na-17.spec.ts.
const folder = new URL('../../.github/workflows/', import.meta.url);
const workflows = readdirSync(folder).map((name) => ({
  name,
  // A comment explains; it is not what GitHub runs.
  lines: readFileSync(new URL(name, folder), 'utf8')
    .split('\n')
    .filter((line) => !line.trim().startsWith('#')),
}));
const preview = workflows.find(({ name }) => name === 'preview.yml')?.lines ?? [];

test('every action is named by a full commit, with the version that commit is', () => {
  const used = workflows.flatMap(({ name, lines }) =>
    lines.filter((line) => /^\s*(- )?uses:/.test(line)).map((line) => `${name}: ${line.trim()}`),
  );

  expect(used.length).toBeGreaterThan(5);
  for (const use of used) {
    expect(use).toMatch(/uses: [\w-]+\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
  }
});

test('no workflow hands its rights to code from a fork', () => {
  for (const { name, lines } of workflows) {
    expect(lines.join('\n'), name).not.toMatch(/pull_request_target|workflow_run/);
  }
});

test('the preview is deployed for a push to an epic branch or by hand, and for nothing else', () => {
  const [, triggers = ''] = /\non:\n((?: .*\n)+)/.exec(preview.join('\n')) ?? [];

  expect(triggers.split('\n').filter(Boolean)).toEqual([
    '  push:',
    "    branches: ['epic/**']",
    '  workflow_dispatch:',
  ]);
});

test('GitHub’s own token may only read, and one deploy runs at a time without ending the one under way', () => {
  const text = preview.join('\n');

  expect(text).toContain('\npermissions:\n  contents: read\n');
  expect(text).toContain('\nconcurrency:\n  group: preview\n  cancel-in-progress: false\n');
  expect(text).not.toMatch(/: write\b/);
});

test('the Cloudflare token is read by the deploy job alone, which starts for an epic branch only and names the environment', () => {
  const [, deploy = '', refusal = ''] = preview.join('\n').split(/\n {2}(?=[\w-]+:\n {4}name:)/);

  expect(deploy).toMatch(/^deploy:/);
  expect(deploy).toContain("\n    if: startsWith(github.ref, 'refs/heads/epic/')\n");
  expect(deploy).toContain('\n    environment:\n      name: preview\n');
  expect(refusal).toMatch(/^not-an-epic-branch:/);
  expect(refusal).not.toContain('secrets.');
  expect(refusal).toContain('exit 1');
});

test('the token reaches the deploy command and no other step, and that command is the only door to Cloudflare', () => {
  const steps = preview
    .join('\n')
    .split(/\n {6}- /)
    .slice(1);
  const withTheSecret = steps.filter((step) => step.includes('secrets.'));

  // One step learns only whether the secret is there. One step gets it: the deploy command.
  expect(withTheSecret).toHaveLength(2);
  expect(withTheSecret[0]).toContain("TOKEN_IS_SET: ${{ secrets.CLOUDFLARE_API_TOKEN != '' }}");
  expect(withTheSecret[1]).toContain('run: pnpm deploy:preview\n');
  expect(withTheSecret[1]).toContain('CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}');
  expect(preview.join('\n')).not.toMatch(/wrangler|curl|api\.cloudflare/);
});
