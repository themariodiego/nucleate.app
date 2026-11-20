import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '../package.json' with { type: 'json' };
import {
  artifactName,
  browserTests,
  checks,
  keptOf,
  runOfTheChecks,
  stepsIn,
  workflowFile,
} from './lib/checks-workflow.mjs';
import { requiredCheck } from './lib/protection.mjs';

// What must stay true of the workflow whatever else changes in it: it is the one thing in this
// repository that runs with a token of GitHub's on a machine nobody watches, and its check is the
// one every pull request into `main` must pass.
const workflow = readFileSync(new URL(`../${workflowFile}`, import.meta.url), 'utf8');
/** The workflow without its comments, which may name what the workflow itself must not do. */
const said = workflow.replace(/^\s*#.*$/gm, '');
const steps = stepsIn(workflow);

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

it('is one job, which reports under the name the ruleset for main requires', () => {
  const [, jobs = ''] = /^jobs:\n([\s\S]*?)^ {4}steps:$/m.exec(said) ?? [];
  expect(jobs.match(/^ {2}\S.*$/gm), 'The jobs of the workflow').toEqual(['  checks:']);
  // A pull request into main waits for a check of this name. Under another, it waits for ever.
  expect(/^ {4}name: (.*)$/m.exec(jobs)?.[1]).toBe(requiredCheck);
});

// The command each check's step runs. A step is read whole, so that one that carries anything
// more, such as a condition or `continue-on-error`, is not the step that is expected here.
const commands = new Map([
  ['Lint', 'pnpm lint'],
  ['Types', 'pnpm typecheck'],
  ['Unit and worker tests', 'pnpm test'],
  ['Database', 'pnpm db:check'],
  ['Backlog check and budgets', 'pnpm check:backlog && pnpm check:budgets'],
  [browserTests, 'pnpm e2e\nenv:\n  GITHUB_TOKEN: ${{ github.token }}'],
]);

describe('the six checks', () => {
  it('each run under their own name, in order, the command of the factory loop and nothing more', () => {
    expect([...commands.keys()]).toEqual(checks);
    const theirs = steps.filter((step) =>
      checks.some((check) => step.startsWith(`name: ${check}\n`)),
    );
    expect(theirs).toEqual(checks.map((check) => `name: ${check}\nrun: ${commands.get(check)}`));
  });

  it('cannot fail and be passed over: nothing goes on after an error, and no check has a condition', () => {
    expect(said).not.toContain('continue-on-error');
    const conditional = steps.filter((step) => /^\s*if:/m.test(step));
    expect(conditional.map((step) => step.split('\n', 1)[0])).toEqual([
      'name: Keep what the failed browser tests left',
    ]);
    expect(said.match(/^\s*if:/gm), 'The job has no condition either').toHaveLength(1);
    for (const command of commands.values()) expect(command).not.toMatch(/\|\||;|set \+e/);
  });

  it('are, with the database check, every part of `pnpm check`, each run once', () => {
    const ran = ['Database', 'Backlog check and budgets'].flatMap(
      (check) => commands.get(check)?.split(' && ') ?? [],
    );
    expect(ran.sort()).toEqual(manifest.scripts.check.split(' && ').sort());
  });
});

it('keeps what the browser tests left when a run fails, without the videos, for a week', () => {
  // The name is the one story 1.4's test looks for on GitHub, and a person on the run's page.
  expect(keptOf(workflow)).toEqual({
    when: '${{ failure() }}',
    name: artifactName,
    paths: ['test-results/', '!test-results/**/*.webm', '!test-results/**/*.mp4'],
    days: 7,
  });
  // It is the step after the browser tests, the last, and GitHub's own action for artifacts.
  expect(steps.at(-2)).toMatch(new RegExp(`^name: ${browserTests}\n`));
  expect(steps.at(-1)).toMatch(
    /^name: Keep what the failed browser tests left\nif: \$\{\{ failure\(\) \}\}\nuses: actions\/upload-artifact@[0-9a-f]{40} # v\d+\.\d+\.\d+\nwith:\n/,
  );
});

describe('a process that asks whether it is part of a run of this workflow', () => {
  const inARun = { GITHUB_RUN_ID: '44751010057' };
  const ofThisWorkflow = `demo/nucleate.app/${workflowFile}@refs/pull/2/merge`;

  it('is given the run’s number in a run of the checks', () => {
    expect(runOfTheChecks({ ...inARun, GITHUB_WORKFLOW_REF: ofThisWorkflow })).toBe('44751010057');
  });

  it('is given nothing in a run of another workflow, which GitHub gives a number too', () => {
    const ofAnother = 'demo/nucleate.app/.github/workflows/acceptance.yml@refs/heads/main';
    expect(runOfTheChecks({ ...inARun, GITHUB_WORKFLOW_REF: ofAnother })).toBeUndefined();
    expect(runOfTheChecks(inARun)).toBeUndefined();
  });

  it('is given nothing on a builder’s machine', () => {
    expect(runOfTheChecks({})).toBeUndefined();
  });
});
