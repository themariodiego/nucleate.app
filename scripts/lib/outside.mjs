// What story 1.5's tests read of the world outside their own commit, and what they may say of it.
//
// Its criteria are about published things: the preview, the gallery, the text of the epic's pull
// request, the runs GitHub has made of the two workflows. No commit holds those. The preview shows
// what an epic branch last deployed, and does not exist before the first deploy; a line in a pull
// request is written by a person. So, by the rule of docs/TEST_STRATEGY.md, section 6, they are
// evidence and never a reason for a check to fail: a fast run, which is the check every pull
// request must pass, shows what is there and says plainly what is not. A recording is the proof of
// the criterion that QA judges and the product owner watches, and it fails where the real thing is
// missing. What each test proves on its own machine, in every run, is in e2e/na-17.spec.ts.
//
// GitHub is read through a reader that is handed in: `readGitHub` of github.mjs in a browser test,
// recorded answers in a unit test (outside.test.mjs).
import { epicOf } from './acceptance.mjs';
import { listIn } from './checks-runs.mjs';
import { GitHubNotReached, refusal } from './github.mjs';

/**
 * @import { Job, Read, Run } from './checks-runs.mjs'
 */

/**
 * What was read of something outside the commit: what it `shows`, or why it is `missing`, each in
 * words for a person, and the address `at` which a person finds it.
 * @typedef {{ shows: string, at?: string } | { missing: string, at?: string }} Reading
 */

/**
 * What a test may say of a reading, and whether it fails.
 * @param {string} what what the test went to see, as its step says it
 * @param {Reading} reading
 * @param {boolean} recording whether the run is a recording, which proves the criterion
 * @returns {{ said: string, fails?: string }}
 */
export function verdictOn(what, reading, recording) {
  if ('shows' in reading) return { said: reading.shows };
  const said = `Not proven in this run: “${what}”. ${reading.missing}`;
  if (!recording) return { said };
  return { said, fails: `${reading.missing} A recording proves the criterion on the real thing.` };
}

/**
 * A reading of GitHub, or that GitHub could not be asked: not answering is an answer here too.
 * @param {() => Promise<Reading>} look
 * @returns {Promise<Reading>}
 */
async function orNotReached(look) {
  try {
    return await look();
  } catch (error) {
    if (!(error instanceof GitHubNotReached)) throw error;
    return { missing: error.message };
  }
}

/**
 * The lines of an epic's pull request into `main` that name an address, from its newest one.
 * @param {Read} read
 * @param {number} epic the epic's number
 * @param {string} address such as the preview's
 * @returns {Promise<Reading>}
 */
export const pullRequestNaming = (read, epic, address) =>
  orNotReached(async () => {
    const answer = await read('/pulls?state=all&base=main&per_page=100');
    if (answer.status !== 200 || !Array.isArray(answer.body)) {
      return { missing: refusal('the pull requests', answer) };
    }
    const all = /** @type {{ html_url: string, body: string | null, head: { ref: string } }[]} */ (
      answer.body
    );
    const ofEpic = all.find(({ head }) => epicOf(head.ref) === epic);
    if (!ofEpic) {
      return { missing: `GitHub has no pull request into main from the branch of Epic ${epic}.` };
    }
    const lines = (ofEpic.body ?? '').split('\n').filter((line) => line.includes(address));
    const at = ofEpic.html_url;
    if (lines.length === 0) {
      return { at, missing: `The pull request of Epic ${epic} does not name ${address} yet.` };
    }
    return { at, shows: lines.join('\n') };
  });

/**
 * How a step of one of the workflows ended in the newest run that reached it, of the ten newest.
 * A run whose jobs were all left out says nothing of the step and is passed over: a pull request
 * that is closed without being an epic's starts the acceptance workflow and runs none of it. A run
 * that GitHub did not start at all, as when the account's billing stops it, ends the search: its
 * job has no step, and GitHub's reason is a note on the job.
 * @param {Read} read
 * @param {string} workflow the workflow's file, such as `preview.yml`
 * @param {string} step the step's name
 * @returns {Promise<Reading>}
 */
export const stepOnGitHub = (read, workflow, step) =>
  orNotReached(async () => {
    const answer = await read(`/actions/workflows/${workflow}/runs?per_page=10`);
    const runs = /** @type {(Run & { html_url: string })[] | undefined} */ (
      listIn(answer, 'workflow_runs')
    );
    // GitHub knows a workflow once its file has run, or is on the default branch.
    const never = `GitHub has no run of .github/workflows/${workflow} yet`;
    if (answer.status === 404) return { missing: `${never}: it does not know that workflow.` };
    if (!runs) return { missing: refusal(`the runs of ${workflow}`, answer) };
    for (const run of runs) {
      const { id, run_number: number, html_url: at, event, head_branch: branch } = run;
      const started = `Run ${number}, started by a ${event} on ${branch ?? 'a fork'}`;
      const listed = await read(`/actions/runs/${id}/jobs`);
      const jobs = /** @type {Job[] | undefined} */ (listIn(listed, 'jobs'));
      if (!jobs) return { at, missing: refusal(`the jobs of run ${number}`, listed) };
      const ran = jobs.flatMap(({ steps = [] }) => steps).find(({ name }) => name === step);
      if (ran?.conclusion === 'success') {
        return { at, shows: `${started}. The step “${step}” ended in success.` };
      }
      if (ran) {
        const ended = ran.conclusion ? `ended in ${ran.conclusion}` : 'has not ended yet';
        return { at, missing: `${started}: the step “${step}” ${ended}.` };
      }
      if (run.conclusion !== 'failure' || jobs.some(({ steps = [] }) => steps.length > 0)) continue;
      const notes = await Promise.all(
        jobs.map(async ({ id: job }) => {
          const written = await read(`/check-runs/${job}/annotations`);
          const list = Array.isArray(written.body) ? written.body : [];
          return /** @type {{ message: string }[]} */ (list).map(({ message }) => message);
        }),
      );
      const reason = notes.flat().join(' ') || 'GitHub gave no reason.';
      return { at, missing: `${started}: GitHub did not start it. GitHub says: “${reason}”` };
    }
    if (runs.length === 0) return { missing: `${never}.` };
    const newest = `None of the ${runs.length} newest runs of ${workflow}`;
    return { missing: `${newest} reached the step “${step}”.` };
  });
