// The runs of the checks as GitHub holds them: the runs, the jobs of a run, the steps of a job.
// Each function asks through a reader that is handed to it: `readGitHub` of scripts/lib/github.mjs
// in a browser test, recorded answers in a unit test.
import { refusal } from './github.mjs';

/**
 * The parts of GitHub's answers that the tests of story 1.4 read.
 * @typedef {{ status: number, body: unknown }} Answer
 * @typedef {(path: string, options?: { saveTo?: string, within?: number }) => Promise<Answer>} Read
 *   asks GitHub for one thing about the repository, as `readGitHub` does
 * @typedef {{ id: number, run_number: number, name: string, path: string, event: string, conclusion: string | null, head_branch: string | null }} Run
 * @typedef {{ name: string, status: string, conclusion: string | null }} Step
 * @typedef {{ id: number, html_url: string, steps?: Step[] }} Job
 * @typedef {{ id: number, name: string, size_in_bytes: number, expired: boolean, expires_at: string }} Artifact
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
 * The jobs of a run. For a run that was started again, GitHub lists those of its last attempt.
 * @param {Read} read
 * @param {Run} run
 */
export async function jobsOf(read, { id, run_number }) {
  const body = await given(read, `the jobs of run ${run_number}`, `/actions/runs/${id}/jobs`);
  return /** @type {{ jobs: Job[] }} */ (body).jobs;
}

/**
 * The steps of a run, each with the job it is a step of.
 * @param {Read} read
 * @param {Run} run
 */
export const stepsOf = async (read, run) =>
  (await jobsOf(read, run)).flatMap((job) => (job.steps ?? []).map((step) => ({ ...step, job })));
