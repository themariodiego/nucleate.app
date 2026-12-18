// A failed run of the checks, as a person finds it on GitHub: the log of its browser tests, which
// names the failed test with its screenshot and its trace, and the artifact that holds both files.
// Which run is opened, what is read in it and what may be said of it is decided here, from
// GitHub's answers alone, so that recorded answers can be given to it (failed-run.test.mjs).
//
// Opening another run is evidence, and never a reason for a check to fail: what a run of some
// other pull request left on GitHub is no part of the change a run of the checks is checking. So
// nothing here throws for what a run left, or for what GitHub no longer has. A run that does not
// show a failed browser test with both files is passed over, and that is said.
import { dirname } from 'node:path';
import { jobsPath, listIn, runsPath } from './checks-runs.mjs';
import {
  artifactName,
  browserTests,
  isBrowserResultsArtifact,
  shardNumberOf,
} from './checks-workflow.mjs';
import { jobLogReader } from './job-log.mjs';
import { GitHubNotReached, refusal } from './github.mjs';

/**
 * @import { Artifact, Job, Read, Run } from './checks-runs.mjs'
 */

/**
 * @typedef {{ trace: string, screenshot: string }} Left the trace of a failed test and the
 *   screenshot beside it, as paths
 * @typedef {{ files: string[] } | { refused: string } | { storeNotReached: string }} Opening what
 *   came of fetching an artifact's file: the paths in it, or GitHub's refusal in plain words, or
 *   the host of the store this machine could not reach
 * @typedef {(artifact: Artifact) => Promise<Opening>} Open fetches an artifact's file
 */

/**
 * A failed run that shows a failed browser test: its log counts one and names its screenshot and
 * its trace. Of its artifact, one of three things is known: what it `holds`, opened here; that it
 * is `gone`; or that it was `notOpened` here, and then perhaps `reported` by a run on GitHub.
 * @typedef {object} FailedRun
 * @property {Run} run
 * @property {Job} job the job its browser tests failed in, whose log it is
 * @property {string[]} counted the lines of the log that count the failed tests and name the first
 * @property {Left} named what the log names
 * @property {Artifact} [artifact] GitHub's record of its artifact, while there is one to open
 * @property {Left} [holds] what the artifact holds, when this machine opened it
 * @property {string} [gone] why there is no artifact to open
 * @property {string} [notOpened] the store this machine could not reach for the artifact's file
 * @property {{ run: Run, job: Job, holds: Left }} [reported] the run on GitHub that opened the
 *   artifact, with what its log says the artifact holds
 */

/**
 * What looking for a failed run on GitHub found.
 * @typedef {object} Found
 * @property {number} failedRuns how many failed runs were read
 * @property {string[]} passedOver the runs that were not opened, each with the reason
 * @property {FailedRun} [toOpen] the failed run to show
 * @property {string} [unread] why GitHub could not be read at all
 */

/**
 * The trace of a failed test and the screenshot beside it, among paths: the lines of a log, the
 * files of an artifact. Nothing, when no trace has a screenshot beside it: a test that opens a
 * browser of its own leaves a trace alone. The folder of a failed test lies at the top of the
 * results folder. Deeper lie the runs that tests started themselves, one of which fails on purpose
 * in every run.
 * @param {string[]} paths
 * @param {string} [top] what the path of the results folder starts with
 * @returns {Left | undefined}
 */
export function traceAndScreenshot(paths, top = '') {
  for (const trace of paths) {
    if (!trace.startsWith(top) || !/^[^/]+\/trace\.zip$/.test(trace.slice(top.length))) continue;
    const beside = `${dirname(trace)}/test-failed-`;
    const screenshot = paths.find((path) => path.startsWith(beside) && path.endsWith('.png'));
    if (screenshot) return { trace, screenshot };
  }
  return undefined;
}

/**
 * How the second test says, in a run's output, that it opened an artifact: by the artifact's own
 * number, since a run that is started again keeps one for each attempt.
 * @param {Run} run the failed run
 * @param {Artifact} artifact its artifact
 */
const openedSays = ({ run_number }, { id }) =>
  `AC2 opened on GitHub artifact ${id} of failed run ${run_number}, which holds `;

/**
 * The line a run writes in its output when it has opened the artifact of a failed run. On GitHub
 * that output is the log of the browser tests, where a machine that cannot open the artifact
 * reads it back.
 * @param {{ run: Run, artifact: Artifact, holds: Left }} opened
 */
export const reportOfOpening = ({ run, artifact, holds }) =>
  `${openedSays(run, artifact)}${holds.trace} and ${holds.screenshot}`;

/**
 * A reader that stops asking at a given moment, and gives each request only the time that is left.
 * A test has a limit of its own, and reading another run's evidence may not use it up.
 * @param {Read} read
 * @param {number} until the moment, in milliseconds as `Date.now()` counts them
 * @returns {Read}
 */
export const readerUntil = (read, until) => async (path, options) => {
  const within = until - Date.now();
  if (within <= 0) throw new GitHubNotReached('Reading GitHub took longer than the test gives it.');
  return read(path, { ...options, within });
};

/**
 * What a failed run shows of a failed browser test, read from its jobs and its log. Nothing, when
 * its browser tests did not fail: then it says nothing about them. A sentence, when they failed
 * and the run is passed over all the same: the reason. A run that was started again counts as its
 * last attempt: the jobs GitHub lists for a run are that one's.
 * @param {Read} read
 * @param {Run} run
 * @returns {Promise<FailedRun | string | undefined>}
 */
async function failedTestOf(read, run) {
  const it = `Run ${run.run_number}`;
  const answer = await read(jobsPath(run.id));
  const jobs = /** @type {Job[] | undefined} */ (listIn(answer, 'jobs'));
  if (!jobs) return `${it}: ${refusal('its jobs', answer)}`;
  const failedJobs = jobs.filter(({ steps = [] }) =>
    steps.some(({ name, conclusion }) => name === browserTests && conclusion === 'failure'),
  );
  if (failedJobs.length === 0) return undefined;

  const logs = jobLogReader(read, run, jobs);
  /** @type {string | undefined} */
  let firstReason;
  try {
    for (const job of failedJobs) {
      const log = await logs.readLog(job);
      if (log.status !== 200 || typeof log.body !== 'string') {
        firstReason ??= `${it}: ${refusal('its log', log)}`;
        continue;
      }
      // Each line of a log starts with the moment it was written.
      const lines = log.body.split('\n').map((line) => line.replace(/^\S+Z /, '').trimEnd());
      // Playwright counts the failed tests when it has run any. It has not when a spec could not be
      // loaded, or was left with `.only`, or the app did not start: such a run keeps an artifact too.
      const counted = lines.findIndex((line) => /^\s*\d+ failed$/.test(line));
      if (counted === -1) {
        firstReason ??= `${it} stopped before any test ran: its log counts no failed test.`;
        continue;
      }
      const named = traceAndScreenshot(
        lines.map((line) => line.trim()),
        'test-results/',
      );
      if (!named) {
        firstReason ??= `${it} failed in a test that left no screenshot beside its trace.`;
        continue;
      }
      if (!/\/actions\/runs\/\d+\/job\/\d+$/.test(job.html_url)) {
        firstReason ??= `${it}: GitHub gave no address for its log.`;
        continue;
      }
      return { run, job, counted: lines.slice(counted, counted + 2), named };
    }
  } finally {
    await logs.close();
  }
  return firstReason;
}

/**
 * The newest passed run on GitHub in which the second test opened this very artifact, with the
 * trace and the screenshot its log says the artifact holds. Nothing, when none of the three newest
 * has written that, or what it wrote names no trace with a screenshot beside it.
 * @param {Read} read
 * @param {Run} failedRun
 * @param {Artifact} artifact
 */
async function reportedByARun(read, failedRun, artifact) {
  const says = openedSays(failedRun, artifact);
  const passed = /** @type {Run[] | undefined} */ (
    listIn(await read(runsPath('status=success')), 'workflow_runs')
  );
  const later = (passed ?? []).filter((run) => run.run_number > failedRun.run_number);
  for (const run of later.slice(0, 3)) {
    const jobs = /** @type {Job[] | undefined} */ (listIn(await read(jobsPath(run.id)), 'jobs'));
    if (!jobs) continue;
    const browserJobs = jobs.filter(
      ({ steps }) => !steps || steps.some(({ name }) => name === browserTests),
    );
    const logs = jobLogReader(read, run, jobs);
    try {
      for (const job of browserJobs) {
        const log = await logs.readLog(job);
        if (log.status !== 200 || typeof log.body !== 'string') continue;
        const [, wrote = ''] = log.body.split(says, 2);
        const holds = traceAndScreenshot((wrote.split('\n', 1)[0] ?? '').trim().split(' and '));
        if (holds) return { run, job, holds };
      }
    } finally {
      await logs.close();
    }
  }
  return undefined;
}

/**
 * What there is to open of a failed run's artifact, and what came of opening it. Prefers the
 * artifact uploaded by the failed shard (for sharded runs) before falling back to the legacy
 * single-job name or any other non-expired browser-test-results artifact.
 * @param {{ read: Read, open: Open }} github
 * @param {Run} run
 * @param {Job} [job]
 * @returns {Promise<Pick<FailedRun, 'artifact' | 'holds' | 'gone' | 'notOpened' | 'reported'>>}
 */
async function artifactOf({ read, open }, run, job) {
  const answer = await read(`/actions/runs/${run.id}/artifacts`);
  const listed = /** @type {Artifact[] | undefined} */ (listIn(answer, 'artifacts'));
  if (!listed) return { gone: refusal('its artifacts', answer) };
  const shard = shardNumberOf(job?.name);
  const preferred = shard ? `${artifactName}-shard-${shard}` : undefined;
  const live = listed.filter(({ expired }) => !expired);
  const artifact =
    (preferred ? live.find(({ name }) => name === preferred) : undefined) ??
    live.find(({ name }) => name === artifactName) ??
    live.find(({ name }) => isBrowserResultsArtifact(name));
  if (!artifact) return { gone: 'GitHub no longer keeps its artifact.' };

  const opening = await open(artifact);
  // An artifact GitHub lists and does not hand over is one it no longer keeps.
  if ('refused' in opening) {
    return { gone: `GitHub lists its artifact and does not hand it over. ${opening.refused}` };
  }
  if ('files' in opening) {
    const holds = traceAndScreenshot(opening.files);
    if (!holds) return { gone: 'Its artifact holds no trace with a screenshot beside it.' };
    return { artifact, holds };
  }
  // What this machine cannot open, a run of the checks on GitHub can: read what one wrote.
  const reported = await reportedByARun(read, run, artifact);
  return { artifact, notOpened: opening.storeNotReached, ...(reported ? { reported } : {}) };
}

/** Whether a failed run shows the whole criterion: its log, and what its artifact holds. */
const showsBothFiles = (/** @type {FailedRun} */ { holds, reported }) => Boolean(holds ?? reported);

/**
 * @param {{ read: Read, open: Open }} github
 * @returns {Promise<Found>}
 */
async function lookForAFailedRun({ read, open }) {
  const answer = await read(runsPath('status=failure'));
  const failedRuns = /** @type {Run[] | undefined} */ (listIn(answer, 'workflow_runs'));
  if (!failedRuns) {
    const unread = refusal('the failed runs of the checks', answer);
    return { failedRuns: 0, passedOver: [], unread };
  }
  // In the order GitHub lists them, the newest first: each failed run that shows a failed browser
  // test, or the reason one is passed over. The first whose artifact was opened ends the search.
  /** @type {(FailedRun | string)[]} */
  const looked = [];
  for (const run of failedRuns) {
    const failed = await failedTestOf(read, run);
    if (failed === undefined) continue;
    const found =
      typeof failed === 'string'
        ? failed
        : { ...failed, ...(await artifactOf({ read, open }, run, failed.job)) };
    looked.push(found);
    if (typeof found !== 'string' && showsBothFiles(found)) break;
  }
  const candidates = looked.filter((found) => typeof found !== 'string');
  // Failing that, a run whose artifact is kept and unopened comes before one whose artifact is gone.
  const toOpen =
    candidates.find(showsBothFiles) ??
    candidates.find(({ notOpened }) => notOpened) ??
    candidates[0];
  const before = toOpen ? looked.slice(0, looked.indexOf(toOpen)) : looked;
  const unopened =
    'this machine cannot open its artifact, and no run of the checks has reported opening it.';
  const passedOver = before.map((found) =>
    typeof found === 'string' ? found : `Run ${found.run.run_number}: ${found.gone ?? unopened}`,
  );
  return { failedRuns: failedRuns.length, passedOver, ...(toOpen ? { toOpen } : {}) };
}

/**
 * Looks on GitHub for a failed run of the checks that shows a failed browser test, and opens it:
 * its log, and its artifact through `open`. GitHub not answering is an answer here too: `unread`.
 * @param {{ read: Read, open: Open }} github
 * @returns {Promise<Found>}
 */
export async function failedRunOnGitHub(github) {
  try {
    return await lookForAFailedRun(github);
  } catch (error) {
    if (!(error instanceof GitHubNotReached)) throw error;
    return { failedRuns: 0, passedOver: [], unread: error.message };
  }
}

/**
 * What the second test may say of what was found, and whether it fails.
 *
 * In a run of the checks it never fails for what was found: the run has proven on its own machine
 * that a failed browser test leaves both files, and the workflow's own test holds that a failed
 * run keeps them. Outside a run it fails in two cases, where passing would show nothing: GitHub
 * was not read, or GitHub keeps an artifact that this machine cannot open and that no run of the
 * checks has reported opening.
 * @param {Found} found
 * @param {boolean} inARun whether the test is part of a run of the checks on GitHub
 * @returns {{ said: string, fails?: string }}
 */
export function verdictOn({ failedRuns, toOpen, unread }, inARun) {
  const onGitHub = 'that the log and the artifact of a failed run open on GitHub';
  if (unread) {
    const said = `GitHub was not read. ${unread} Not proven in this run: ${onGitHub}.`;
    return inARun ? { said } : { said, fails: unread };
  }
  if (!toOpen) {
    const said =
      `Of the newest failed runs of the checks (${failedRuns} read), none shows a failed ` +
      `browser test with its screenshot and its trace. Not proven today: ${onGitHub}.`;
    return { said };
  }
  const { run, holds, gone, notOpened, reported } = toOpen;
  const log = `Run ${run.run_number} failed. Its log was opened`;
  if (holds) return { said: `${log}, and its artifact, which holds the screenshot and the trace.` };
  if (gone) {
    const unproven = 'Not proven today: that GitHub hands both files over.';
    return { said: `${log}, and names the screenshot and the trace. ${gone} ${unproven}` };
  }
  const here =
    `Its artifact was not opened here: this machine does not reach ${notOpened}, where GitHub ` +
    'keeps the file.';
  if (reported) {
    const there =
      `Run ${reported.run.run_number} on GitHub opened it, and its log names the screenshot and ` +
      'the trace in it.';
    return { said: `${log}. ${here} ${there}` };
  }
  const unproven = 'that the artifact holds the screenshot and the trace';
  const said =
    `${log}. ${here} No run of the checks has reported opening it. Not proven in this run: ` +
    `${unproven}.`;
  if (inARun) return { said };
  const fails =
    `GitHub keeps the artifact of run ${run.run_number}, this machine cannot open it, and no run ` +
    `of the checks has reported opening it. So nothing here shows ${unproven}. A run of the ` +
    'checks on GitHub opens it and says so in its log: let one finish, then run this test again.';
  return { said, fails };
}
