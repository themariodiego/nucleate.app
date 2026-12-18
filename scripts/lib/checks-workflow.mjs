// The names the workflow of the checks gives its parts, and what its file says it keeps of a failed
// run. The tests that read a run back from GitHub look for these names, and so does a person on the
// run's page. The file itself is read by workflow-files.mjs, as every workflow's is.
import { jobsIn } from './workflow-files.mjs';

/** The workflow's file, from the checkout's folder. */
export const workflowFile = '.github/workflows/checks.yml';

/**
 * The run of this workflow that a process is part of, on GitHub's machine: its number among the
 * repository's runs. Nothing anywhere else, and nothing in a run of another workflow: GitHub sets
 * `GITHUB_RUN_ID` in every run, and names the workflow's file in `GITHUB_WORKFLOW_REF`, as
 * `owner/repository/.github/workflows/checks.yml@refs/pull/2/merge`.
 * @param {Record<string, string | undefined>} env the environment of the process
 */
export const runOfTheChecks = (env) =>
  env.GITHUB_WORKFLOW_REF?.includes(`/${workflowFile}@`) ? env.GITHUB_RUN_ID : undefined;

/** The browser tests' step: the check whose failure leaves a screenshot and a trace. */
export const browserTests = 'Browser tests';

/** How many shards the browser tests run across on GitHub. */
export const browserShards = 10;

/** The checks the first criterion of story 1.4 names, by the names of their steps, in order. */
export const checks = [
  ...['Lint', 'Types', 'Unit and worker tests', 'Database', 'Backlog check and budgets'],
  browserTests,
];

/** The base name of the artifact in which a failed run keeps what its browser tests left. */
export const artifactName = 'browser-test-results';

/** The artifact name expression the sharded browser job uploads under. */
export const shardArtifactName = `${artifactName}-shard-\${{ matrix.shard }}`;

/**
 * Whether an artifact name belongs to a failed run's browser test results: the legacy single-job
 * name (`browser-test-results`) or a sharded run's (`browser-test-results-shard-<n>`).
 * @param {string} name
 */
export const isBrowserResultsArtifact = (name) =>
  name === artifactName || name.startsWith(`${artifactName}-`);

/**
 * The shard number named by a sharded browser job (such as `Browser tests (3 of 10)` or
 * `Browser tests (3/10)`), or nothing for a single-job run.
 * @param {string | undefined} jobName
 */
export const shardNumberOf = (jobName) =>
  /\((?:shard\s+)?(\d+)\s*(?:of|\/)\s*\d+\)$/i.exec(jobName ?? '')?.[1];

/**
 * The steps of every job in the workflow, in order, each as its own text: without the comments,
 * and from the left edge. A step starts with its `name:`, or with `uses:` when it has none.
 * @param {string} workflow the text of the workflow's file
 */
export const stepsIn = (workflow) => jobsIn(workflow).flatMap(({ steps }) => steps);

/**
 * What the workflow keeps of a run, read from the step that uploads an artifact: when it runs,
 * under which name, which paths (one that starts with `!` is left out), and for how many days.
 * @param {string} workflow the text of the workflow's file
 */
export function keptOf(workflow) {
  const step = stepsIn(workflow).find((text) => /^uses: actions\/upload-artifact@/m.test(text));
  const of = (/** @type {RegExp} */ line) => line.exec(step ?? '')?.[1] ?? '';
  return {
    when: of(/^if: (.*)$/m),
    name: of(/^ {2}name: (.*)$/m),
    paths: of(/^ {2}path: \|\n((?: {4}.*\n?)+)/m)
      .split('\n')
      .map((path) => path.trim())
      .filter(Boolean),
    days: Number(of(/^ {2}retention-days: (\d+)$/m)),
  };
}
