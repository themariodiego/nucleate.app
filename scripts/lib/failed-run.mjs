// A failed run of the checks, as a person finds it on GitHub: the log of its browser tests, which
// names the failed test with its screenshot and its trace, and the artifact that holds both files.
// Which run is opened, what is read in it and what may be said of it is decided here, from
// GitHub's answers alone, so that recorded answers can be given to it (failed-run.test.mjs).
import { dirname } from 'node:path';
import { given, jobsOf, runsOfTheChecks, stepsOf } from './checks-runs.mjs';
import { artifactName, browserTests } from './checks-workflow.mjs';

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
 * A failed run that shows a failed browser test.
 * @typedef {object} FailedRun
 * @property {Run} run
 * @property {Job} job the job its browser tests failed in, whose log it is
 * @property {string[]} counted the lines of the log that count the failed tests and name the first
 * @property {Left} named what the log names
 * @property {Artifact} [artifact] GitHub's record of its artifact, while it keeps one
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
 * files of an artifact. The folder of a failed test lies at the top of the results folder. Deeper
 * lie the runs that tests started themselves, one of which fails on purpose in every run.
 * @param {string[]} paths
 * @param {string} [top] what the path of the results folder starts with
 * @returns {Left}
 */
export function traceAndScreenshot(paths, top = '') {
  const trace =
    paths.find(
      (path) => path.startsWith(top) && /^[^/]+\/trace\.zip$/.test(path.slice(top.length)),
    ) ?? '';
  const beside = `${dirname(trace)}/test-failed-`;
  const screenshot = paths.find((path) => path.startsWith(beside) && path.endsWith('.png')) ?? '';
  return { trace, screenshot };
}

/**
 * How the second test says, in a run's output, that it opened the artifact of a failed run.
 * @param {Run} run the failed run
 */
const openedSays = ({ run_number }) =>
  `AC2 opened on GitHub the log of run ${run_number} and its artifact, which holds `;

/**
 * The line a run writes in its output when it has opened the artifact of a failed run.
 * @param {{ run: Run, artifact: Artifact, holds: Left }} opened
 */
export const reportOfOpening = ({ run, holds }) =>
  `${openedSays(run)}${holds.trace} and ${holds.screenshot}`;

/**
 * The newest of these failed runs in which the browser tests failed and whose artifact GitHub
 * still keeps, with the job they failed in. Nothing, when none of them is one. A run that was
 * started again counts as its last attempt: the jobs GitHub lists for a run are that one's.
 * @param {Read} read
 * @param {Run[]} failedRuns
 */
async function newestFailedBrowserTests(read, failedRuns) {
  for (const run of failedRuns) {
    const failed = (await stepsOf(read, run)).find(
      ({ name, conclusion }) => name === browserTests && conclusion === 'failure',
    );
    if (!failed) continue;
    const what = `the artifacts of run ${run.run_number}`;
    const body = await given(read, what, `/actions/runs/${run.id}/artifacts`);
    const { artifacts } = /** @type {{ artifacts: Artifact[] }} */ (body);
    const artifact = artifacts.find(({ name, expired }) => name === artifactName && !expired);
    if (artifact) return { run, job: failed.job, artifact };
  }
  return undefined;
}

/**
 * The newest passed run on GitHub in which the second test opened the artifact of this failed run,
 * with what its log says the artifact holds. Nothing, when none of the last three has yet.
 * @param {Read} read
 * @param {Run} failedRun
 */
async function openedInARun(read, failedRun) {
  const says = openedSays(failedRun);
  for (const run of (await runsOfTheChecks(read, 'status=success')).slice(0, 3)) {
    for (const job of await jobsOf(read, run)) {
      const what = `the log of run ${run.run_number}`;
      const log = String(await given(read, what, `/actions/jobs/${job.id}/logs`));
      const [, holds] = log.split(says, 2);
      if (holds) {
        const [trace = '', screenshot = ''] = (holds.split('\n', 1)[0]?.trim() ?? '').split(
          ' and ',
        );
        return { run, job, holds: { trace, screenshot } };
      }
    }
  }
  return undefined;
}

/**
 * Looks on GitHub for a failed run of the checks to open, and opens it: its log, and its artifact
 * through `open`.
 * @param {{ read: Read, open: Open }} github
 * @returns {Promise<Found>}
 */
export async function failedRunOnGitHub({ read, open }) {
  const failedRuns = await runsOfTheChecks(read, 'status=failure');
  const newest = await newestFailedBrowserTests(read, failedRuns);
  if (!newest) return { failedRuns: failedRuns.length, passedOver: [] };
  const { run, job, artifact } = newest;

  const log = String(
    await given(read, 'the log of the failed job', `/actions/jobs/${job.id}/logs`),
  );
  // Each line of a log starts with the moment it was written.
  const lines = log.split('\n').map((line) => line.replace(/^\S+Z /, '').trimEnd());
  const counted = lines.findIndex((line) => /^\s*\d+ failed$/.test(line));
  const of = `the log of run ${run.run_number}`;
  if (counted === -1) throw new Error(`No line of ${of} counts the failed tests.`);
  if (!/\/actions\/runs\/\d+\/job\/\d+$/.test(job.html_url)) {
    throw new Error(`GitHub gave no address for ${of}.`);
  }
  const named = traceAndScreenshot(
    lines.map((line) => line.trim()),
    'test-results/',
  );
  if (!named.trace) throw new Error(`No trace of a failed test is named in ${of}.`);
  if (!named.screenshot) throw new Error(`No screenshot of the same test is named in ${of}.`);
  const failed = { run, job, counted: lines.slice(counted, counted + 2), named, artifact };

  const opening = await open(artifact);
  if ('refused' in opening) throw new Error(opening.refused);
  if ('files' in opening) {
    const holds = traceAndScreenshot(opening.files);
    const inIt = `in the artifact of run ${run.run_number}`;
    if (!holds.trace) throw new Error(`No trace of a failed test is ${inIt}.`);
    if (!holds.screenshot) throw new Error(`No screenshot of the same test is ${inIt}.`);
    return { failedRuns: failedRuns.length, passedOver: [], toOpen: { ...failed, holds } };
  }
  // What this machine cannot open, a run of the workflow has opened or will: read what it said.
  const reported = await openedInARun(read, run);
  const notOpened = opening.storeNotReached;
  const toOpen = { ...failed, notOpened, ...(reported ? { reported } : {}) };
  return { failedRuns: failedRuns.length, passedOver: [], toOpen };
}

/**
 * What the second test says of what was found, in the run's output, and whether it fails.
 * @param {Found} found
 * @param {boolean} inARun whether the test is part of a run of the checks on GitHub
 * @returns {{ said: string, fails?: string }}
 */
export function verdictOn({ failedRuns, toOpen }, inARun) {
  if (!toOpen) {
    // Not a fault, and not hidden: a failed run's artifact is kept for seven days, and a suite
    // that stays green leaves none. What is said is what was read: these runs, each as its last
    // attempt.
    const said =
      `Read: the ${failedRuns} newest failed runs of the checks. In none did a browser ` +
      'test fail in the last attempt and leave an artifact that GitHub still keeps. It keeps ' +
      'one for seven days. So there is no failed run to open today.';
    return { said };
  }
  const { run, artifact, holds, notOpened, reported } = toOpen;
  if (artifact && holds) return { said: reportOfOpening({ run, artifact, holds }) };
  // A builder's cloud session may reach GitHub and not the store GitHub keeps the file in. That
  // is no fault of the checks, and it is said where it is not missed. On GitHub's machine, in
  // every run of the workflow, nothing excuses it: there the file is opened or the test fails.
  const why = `this machine’s network does not reach ${notOpened}, where GitHub keeps the file`;
  const there = reported
    ? `Run ${reported.run.run_number} on GitHub opened it, and its log says it holds ` +
      `${reported.holds.trace} and ${reported.holds.screenshot}`
    : 'No run on GitHub has opened it yet. The next run of the checks does';
  const said =
    `AC2 opened on GitHub the log of run ${run.run_number}. It did not open its artifact: ` +
    `${why}. ${there}.`;
  return inARun ? { said, fails: `The artifact was not opened: ${why}.` } : { said };
}
