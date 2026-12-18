// The runs of the checks as GitHub holds them: the runs, the jobs of a run, the steps of a job.
// Each function asks through a reader that is handed to it: `readGitHub` of scripts/lib/github.mjs
// in a browser test, recorded answers in a unit test.
import { browserTests, checks } from './checks-workflow.mjs';
import { refusal } from './github.mjs';

/**
 * The parts of GitHub's answers that the tests of story 1.4 read.
 * @typedef {{ status: number, body: unknown }} Answer
 * @typedef {(path: string, options?: { saveTo?: string, within?: number }) => Promise<Answer>} Read
 *   asks GitHub for one thing about the repository, as `readGitHub` does
 * @typedef {{ id: number, run_number: number, run_attempt?: number, name: string, path: string, event: string, conclusion: string | null, head_branch: string | null }} Run
 * @typedef {{ name: string, status: string, conclusion: string | null }} Step
 * @typedef {{ id: number, name?: string, html_url: string, steps?: Step[] }} Job
 * @typedef {{ id: number, name: string, size_in_bytes: number, expired: boolean, expires_at: string | null }} Artifact
 */

/**
 * What was asked for, or an error that says in plain words that GitHub did not give it.
 * @param {Read} read
 * @param {string} what what is asked for, such as "the runs of the checks"
 * @param {string} path
 */
export async function given(read, what, path) {
  const answer = await read(path);
  if (answer.status !== 200) throw new Error(refusal(what, answer));
  return answer.body;
}

/**
 * The list GitHub answered with under `key`. Nothing, when it refused or answered with something
 * else: for a caller that goes on without it and says so.
 * @param {Answer} answer
 * @param {string} key such as `workflow_runs`
 * @returns {unknown[] | undefined}
 */
export function listIn({ status, body }, key) {
  if (status !== 200 || typeof body !== 'object' || body === null) return undefined;
  const list = /** @type {Record<string, unknown>} */ (body)[key];
  return Array.isArray(list) ? list : undefined;
}

/**
 * Where GitHub lists the newest runs of the workflow that a pull request started.
 * @param {string} filter such as `status=failure`
 */
export const runsPath = (filter) =>
  `/actions/workflows/checks.yml/runs?event=pull_request&per_page=10&${filter}`;

/**
 * The newest runs of the workflow that a pull request started.
 * @param {Read} read
 * @param {string} filter such as `status=failure`
 */
export async function runsOfTheChecks(read, filter) {
  const body = await given(read, 'the runs of the checks', runsPath(filter));
  return /** @type {{ workflow_runs: Run[] }} */ (body).workflow_runs;
}

/**
 * Where GitHub lists the jobs of a run: up to 100 so a sharded run never truncates on page 1.
 * @param {number} id
 */
export const jobsPath = (id) => `/actions/runs/${id}/jobs?per_page=100`;

/**
 * The jobs of a run. For a run that was started again, GitHub lists those of its last attempt.
 * @param {Read} read
 * @param {Run} run
 */
export async function jobsOf(read, { id, run_number }) {
  const body = await given(read, `the jobs of run ${run_number}`, jobsPath(id));
  return /** @type {{ jobs: Job[] }} */ (body).jobs;
}

/**
 * The steps of a run, each with the job it is a step of.
 * @param {Read} read
 * @param {Run} run
 */
export const stepsOf = async (read, run) =>
  (await jobsOf(read, run)).flatMap((job) => (job.steps ?? []).map((step) => ({ ...step, job })));

/**
 * What a run did with a check: how its step (or all shards of its step) ended, or that it is
 * running, or that it did not run.
 * @param {Step[]} steps
 * @param {string} check the name of the check's step
 */
export function resultOf(steps, check) {
  const matching = steps.filter(({ name }) => name === check);
  if (matching.length === 0) return 'not run';
  if (matching.some(({ status }) => status === 'in_progress')) return 'running';
  if (matching.some(({ conclusion }) => conclusion === 'failure' || conclusion === 'timed_out')) {
    return 'failure';
  }
  if (matching.some(({ conclusion }) => conclusion === 'cancelled')) return 'cancelled';
  if (matching.every(({ conclusion }) => conclusion === 'success')) return 'success';
  if (
    matching.some(({ conclusion }) => conclusion === 'success') &&
    matching.some(({ status }) => status === 'queued')
  ) {
    return 'running';
  }
  const other = matching.find(({ conclusion }) => conclusion !== null && conclusion !== 'success');
  return other?.conclusion ?? 'not run';
}

/**
 * Whether every check ran in a run: each passed or failed, none was skipped. In the run a test is
 * itself part of, the browser tests cannot have ended: there they are running.
 * @param {Step[]} steps
 * @param {boolean} [fromInside] whether the one who asks is a browser test of this very run
 */
export const everyCheckRan = (steps, fromInside = false) =>
  checks.every((check) => {
    const result = resultOf(steps, check);
    const stillRunning = fromInside && check === browserTests && result === 'running';
    return result === 'success' || result === 'failure' || stillRunning;
  });

/**
 * The newest finished run in which every check ran, with its steps: of this branch's own pull
 * request if it has one, of another pull request if not. Nothing, when GitHub lists none.
 *
 * The runs are asked for by their result. A run in which every check ran has passed or failed, and
 * GitHub counts as finished also the runs that a newer push ended: with a push after every commit,
 * ten of those in a row would fill a list of the newest finished runs.
 * @param {Read} read
 * @param {string} branch the branch of this checkout
 */
export async function aFinishedRun(read, branch) {
  const passed = await runsOfTheChecks(read, 'status=success');
  const failed = await runsOfTheChecks(read, 'status=failure');
  const newestFirst = [...passed, ...failed].sort((a, b) => b.run_number - a.run_number);
  const own = newestFirst.filter(({ head_branch }) => head_branch === branch);
  const others = newestFirst.filter(({ head_branch }) => head_branch !== branch);
  for (const run of [...own, ...others]) {
    const steps = await stepsOf(read, run);
    if (everyCheckRan(steps)) return { run, steps };
  }
  return undefined;
}
