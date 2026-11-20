import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// What must stay true of the workflow whatever else changes in it: it is the one thing in this
// repository that runs with a token of GitHub's on a machine nobody watches.
const workflow = readFileSync(new URL('../.github/workflows/checks.yml', import.meta.url), 'utf8');
/** The workflow without its comments, which may name what the workflow itself must not do. */
const said = workflow.replace(/^\s*#.*$/gm, '');

it('is started by a pull request and by nothing else', () => {
  expect(/^on:\n((?: .*\n)+)/m.exec(said)?.[1]).toBe('  pull_request:\n');
  expect(said).not.toContain('pull_request_target');
});

it('gives its token the right to read, and no other', () => {
  const rights = /^permissions:\n((?: .*\n)+)/m.exec(said)?.[1];
  expect(rights).toBe('  contents: read\n  actions: read\n');
  expect(said.match(/permissions:/g), 'No job asks for rights of its own').toHaveLength(1);
});

it('uses no secret of the repository: the only token is the run’s own', () => {
  expect(said).not.toMatch(/\bsecrets\b/);
  const expressions = said.match(/\$\{\{.*?\}\}/g) ?? [];
  expect(expressions.filter((expression) => /token/i.test(expression))).toEqual([
    '${{ github.token }}',
  ]);
});

it('pins every action to a commit, with its version beside it', () => {
  const used = said.match(/uses: .*/g) ?? [];
  expect(used.length).toBeGreaterThan(3);
  for (const action of used) {
    expect(action).toMatch(/^uses: [\w-]+\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
  }
});

it('ends an older run of the same pull request, and no run goes on for hours', () => {
  expect(said).toMatch(/^concurrency:\n {2}group: .*github\.ref.*\n {2}cancel-in-progress: true$/m);
  expect(said).toMatch(/^ {4}timeout-minutes: \d+$/m);
});

it('keeps what the browser tests left when a run fails, without the videos, for a week', () => {
  const [, keeps = ''] =
    /(- name: Keep what the failed browser tests left\n[\s\S]*)$/.exec(said) ?? [];
  expect(keeps).toContain('if: ${{ failure() }}');
  expect(keeps).toMatch(
    /path: \|\n\s+test-results\/\n\s+!test-results\/\*\*\/\*\.webm\n\s+!test-results\/\*\*\/\*\.mp4\n/,
  );
  expect(keeps).toContain('retention-days: 7');
});
