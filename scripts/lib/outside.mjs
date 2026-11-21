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

// By its file: Node is not handed the package's TypeScript by the package's name.
import { forbidsChange } from '../../packages/shared/src/headers.ts';
import { epicOf, wroteIn } from './acceptance.mjs';
import { doorOpenedIn } from './door-proof.mjs';
import { listIn } from './checks-runs.mjs';
import { GitHubNotReached, refusal } from './github.mjs';

/**
 * @import { Job, Read, Run } from './checks-runs.mjs'
 */

/** @typedef {Run & { html_url: string }} RunWithAddress a run with the address of its page */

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

/** How long a fast run may spend, in one test, on everything outside its commit: milliseconds. */
export const patience = 25_000;

/**
 * Looks at something outside the commit for no longer than a check may: `left` milliseconds, or
 * as long as it takes when there is no limit, which is a recording. A fast run is the check every
 * pull request must pass, and a gallery that is slow, or holds one story more, must never turn it
 * red. So a look that is not over in time is answered with "not reached" and waited for no more.
 * It goes on by itself, and whatever it does or throws later is nobody's failure.
 * @param {() => Promise<Reading | undefined>} look
 * @param {number | undefined} left
 * @returns {Promise<Reading | undefined>}
 */
export async function lookedAtWithin(look, left) {
  if (left === undefined) return look();
  /** @type {Reading} */
  const notReached = {
    missing: `Not reached in time. A check spends no more than ${patience / 1000} seconds of a test on what is outside its commit, however slow that is and however much of it there is.`,
  };
  if (left <= 0) return notReached;
  /** @type {NodeJS.Timeout | undefined} */
  let timer;
  const looking = look();
  // Left behind, it may still fail: that is said nowhere.
  looking.catch(() => undefined);
  /** @type {Promise<Reading>} */
  const tooLate = new Promise((resolve) => {
    timer = setTimeout(() => {
      resolve(notReached);
    }, left);
  });
  try {
    return await Promise.race([looking, tooLate]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * The scripts of a page as it was sent: each with where it is loaded from, or nothing for one that
 * is written into the page itself.
 * @param {string} html @param {string} at the address the page was asked for at
 * @returns {(URL | undefined)[]}
 */
function scriptsIn(html, at) {
  return [...html.matchAll(/<script\b([^>]*)>/gi)].map(([, said = '']) => {
    const [, double, single, bare] =
      /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(said) ?? [];
    const src = double ?? single ?? bare;
    return src === undefined ? undefined : new URL(src, at);
  });
}

/**
 * Whether a page of the preview arrived as the app sent it. The app's page holds scripts from its
 * own address and none that is written into it, so any other script was added on the way: by
 * Cloudflare, which stands before every address of the domain and writes its Web Analytics script
 * into a page unless the page forbids it with `no-transform` in its `Cache-Control`.
 *
 * Cloudflare adds to a page only for a request that says it takes HTML, as a browser's does. Asked
 * for without that, the page arrives as the app sent it and this reading sees nothing (tried on
 * 21 November 2026). The reading says what the page was sent with, so that one line tells apart a
 * deploy that does not say the word yet from a page that said it and was changed all the same.
 * @param {{ at: string, html: string, cacheControl: string | undefined }} page as it arrived at the address it was asked for at
 * @returns {Reading}
 */
export function pageAsItArrived({ at, html, cacheControl }) {
  const asked = `${at}, asked for as a browser asks,`;
  const scripts = scriptsIn(html, at);
  if (scripts.length === 0) {
    return {
      at,
      missing: `${asked} holds no script at all: it is not a page of the app, or this check no longer knows how to read one.`,
    };
  }
  const { origin } = new URL(at);
  const sent = cacheControl ? `with Cache-Control: ${cacheControl}` : 'without a Cache-Control';
  const added = scripts
    .filter((from) => from?.origin !== origin)
    .map((from) => (from ? `a script from ${from.origin}` : 'a script written into the page'));
  if (added.length === 0) {
    const own = scripts.map((from) => from?.pathname).join(', ');
    return { at, shows: `${asked} holds no script but its own: ${own}. It was sent ${sent}.` };
  }
  const whether = forbidsChange(cacheControl)
    ? 'which forbids changing a page on the way, and it was changed all the same'
    : 'which does not forbid changing a page on the way: what is deployed there does not say no-transform yet';
  return {
    at,
    missing: `${asked} holds what the app did not send: ${added.join(', ')}. It was sent ${sent}, ${whether}.`,
  };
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

/**
 * The newest runs of a workflow that one kind of event started, or why they cannot be read.
 * @param {Read} read @param {string} workflow @param {string} event such as `pull_request`
 * @returns {Promise<{ runs: RunWithAddress[] } | { missing: string }>}
 */
async function runsStartedBy(read, workflow, event) {
  const answer = await read(`/actions/workflows/${workflow}/runs?event=${event}&per_page=20`);
  if (answer.status === 404) {
    return {
      missing: `GitHub has no run of .github/workflows/${workflow} yet: it does not know that workflow.`,
    };
  }
  const runs = /** @type {RunWithAddress[] | undefined} */ (listIn(answer, 'workflow_runs'));
  return runs ? { runs } : { missing: refusal(`the runs of ${workflow}`, answer) };
}

/**
 * A step of a named job of a run, as it ended, with the notes the step left on the job. Nothing
 * when the job did not reach the step: a job that was left out has no steps.
 * @param {Read} read @param {RunWithAddress} run @param {string} job @param {string} step
 */
async function stepOfJob(read, run, job, step) {
  // A run whose jobs were all left out, as a closed pull request of a story starts.
  if (run.conclusion === 'skipped') return undefined;
  const listed = await read(`/actions/runs/${run.id}/jobs`);
  const jobs = /** @type {(Job & { name: string })[] | undefined} */ (listIn(listed, 'jobs'));
  const ofJob = jobs?.find(({ name }) => name === job);
  const ran = ofJob?.steps?.find(({ name }) => name === step);
  if (!ofJob || !ran) return undefined;
  const written = await read(`/check-runs/${ofJob.id}/annotations`);
  const notes = /** @type {{ message: string }[]} */ (
    Array.isArray(written.body) ? written.body : []
  );
  return { conclusion: ran.conclusion, notes: notes.map(({ message }) => message) };
}

/**
 * Whether the newest deploy of the preview went in through the demo door with its code, and what
 * it found there (question Q45). On the preview nobody goes in without the code, which is in the
 * Cloudflare dashboard alone, so a test cannot look behind the door: the deploy step does, fails
 * unless it finds the ten demo people and a sign-in as a lead of Alpha, and leaves one line on its
 * job that says so (scripts/lib/door-proof.mjs). Only that line is proof. A deploy that ended in
 * success without it is older than the door's code, and proves nothing of what is behind the door.
 * @param {Read} read
 * @param {{ workflow: string, job: string, step: string }} deploy the workflow's file, and the names of the job and its step that deploy
 * @returns {Promise<Reading>}
 */
export const doorOpenedOnGitHub = (read, { workflow, job, step }) =>
  orNotReached(async () => {
    const answer = await read(`/actions/workflows/${workflow}/runs?per_page=10`);
    const runs = /** @type {RunWithAddress[] | undefined} */ (listIn(answer, 'workflow_runs'));
    if (answer.status === 404) {
      return {
        missing: `GitHub has no run of .github/workflows/${workflow} yet: it does not know that workflow.`,
      };
    }
    if (!runs) return { missing: refusal(`the runs of ${workflow}`, answer) };
    for (const run of runs) {
      const ran = await stepOfJob(read, run, job, step);
      if (!ran) continue;
      const started = `Run ${run.run_number}, started by a ${run.event} on ${run.head_branch ?? 'a fork'}`;
      if (ran.conclusion !== 'success') {
        const ended = ran.conclusion ? `ended in ${ran.conclusion}` : 'has not ended yet';
        return { at: run.html_url, missing: `${started}: the step “${step}” ${ended}.` };
      }
      const said = ran.notes.find(doorOpenedIn);
      if (said) {
        const shows = `${started}. The step “${step}” ended in success, and says: “${said}”`;
        return { at: run.html_url, shows };
      }
      return {
        at: run.html_url,
        missing: `${started}: the step “${step}” ended in success and left no word that it went in through the demo door with the code. Only a deploy that says so proves what is behind the door.`,
      };
    }
    return {
      missing: `None of the ${runs.length} newest runs of ${workflow} reached the step “${step}”.`,
    };
  });

/**
 * One of the two acts of acceptance, as GitHub runs it.
 * @typedef {object} Act
 * @property {string} workflow the workflow's file
 * @property {string} event what a person's own act starts a run with: `pull_request`, `issue_comment`
 * @property {string} job the name of the job that the act is
 * @property {string} step the step that changes the board and writes the change to a branch
 * @property {string} rehearsal the name of the job that rehearses the step on a demo board
 * @property {string} act the act in words, such as `a merge of an epic’s pull request`
 */

/**
 * Whether GitHub has done an act of acceptance because a person did theirs: the newest run that
 * the act's own event started, in which the act's job ran its step, and what the step says it
 * wrote and under whose name. A run that had nothing to do wrote nothing and is passed over. The
 * name itself is asked for and not shown: a reading ends on a page that is filmed.
 *
 * A rehearsal does not count. It runs the same step, under the same name, on a demo board, started
 * by a push: it proves the step on GitHub's machine, and not that a merge marks a story Done or
 * that a comment returns one. When nothing but a rehearsal has run, the reading says so in those
 * words, and the criterion is not proven.
 * @param {Read} read @param {Act} looked
 * @returns {Promise<Reading>}
 */
export const actOnGitHub = (read, { workflow, event, job, step, rehearsal, act }) =>
  orNotReached(async () => {
    const real = await runsStartedBy(read, workflow, event);
    if ('missing' in real) return real;
    for (const run of real.runs) {
      const started = `Run ${run.run_number}, started by a ${run.event} on ${run.head_branch ?? 'a fork'}`;
      const ran = await stepOfJob(read, run, job, step);
      if (!ran) continue;
      if (ran.conclusion !== 'success') {
        const ended = ran.conclusion ? `ended in ${ran.conclusion}` : 'has not ended yet';
        return { at: run.html_url, missing: `${started}: the step “${step}” ${ended}.` };
      }
      // The step's line names who merged or commented, and only a line that does is proof. The
      // name is a login on GitHub: what is shown here ends in a video, so it is left out.
      const wrote = ran.notes.map(wroteIn).find((read) => read !== undefined);
      if (!wrote) continue;
      const shows = `${started}. The step “${step}” ended in success, and says, with the person’s name left out: “${wrote.unnamed}”`;
      return { at: run.html_url, shows };
    }
    const none = `GitHub has no run of ${workflow} that ${act} started and that wrote the board’s change to a branch`;
    const pushes = await runsStartedBy(read, workflow, 'push');
    for (const run of 'runs' in pushes ? pushes.runs : []) {
      const ran = await stepOfJob(read, run, rehearsal, step);
      if (ran?.conclusion !== 'success') continue;
      const rehearsed = `Run ${run.run_number}, a rehearsal started by a push on ${run.head_branch ?? 'a fork'}, ended the step “${step}” in success on a demo board`;
      return {
        at: run.html_url,
        missing: `Only a rehearsal has run. ${none}. ${rehearsed}: that proves the step on GitHub’s machine, and not the criterion.`,
      };
    }
    return { missing: `${none}, and no rehearsal of it either.` };
  });
