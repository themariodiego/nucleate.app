import { describe, expect, it } from 'vitest';
import { GitHubNotReached } from './github.mjs';
import { pullRequestNaming, stepOnGitHub, verdictOn } from './outside.mjs';
import { gallery, preview } from './published.mjs';

/**
 * @import { Answer, Read } from './checks-runs.mjs'
 */

// GitHub's answers, recorded from this repository on 20 November 2026 and cut to the parts that
// are read, with the account's name taken out.

/** A reader that answers each path from a record, and 404 for a path the record does not hold. */
const reader = (/** @type {Record<string, Answer>} */ record) =>
  /** @type {Read} */ (
    (path) => Promise.resolve(record[path] ?? { status: 404, body: { message: 'Not Found' } })
  );
const notReached = /** @type {Read} */ (
  () => Promise.reject(new GitHubNotReached('GitHub could not be reached (no answer).'))
);

describe('what a test may say of what it read outside its commit', () => {
  const step = 'The epic’s pull request on GitHub names the preview';
  const missing = `The pull request of Epic 1 does not name ${preview} yet.`;

  it('says what was read, and fails nothing, in a fast run and in a recording alike', () => {
    const reading = { shows: `- **Preview**: ${preview}` };
    expect(verdictOn(step, reading, false)).toEqual({ said: reading.shows });
    expect(verdictOn(step, reading, true)).toEqual({ said: reading.shows });
  });

  it('says plainly in a fast run what is not proven, and fails nothing: the run is the check of a commit', () => {
    expect(verdictOn(step, { missing }, false)).toEqual({
      said: `Not proven in this run: “${step}”. ${missing}`,
    });
  });

  it('fails a recording for the same thing: a recording proves the criterion', () => {
    const verdict = verdictOn(step, { missing }, true);
    expect(verdict.said).toBe(`Not proven in this run: “${step}”. ${missing}`);
    expect(verdict.fails).toBe(`${missing} A recording proves the criterion on the real thing.`);
  });
});

describe('the lines of the epic’s pull request that name an address', () => {
  const pulls = '/pulls?state=all&base=main&per_page=100';
  const at = 'https://github.com/demo/nucleate.app/pull/1';
  /** @param {string | null} body the text of the epic's pull request */
  const withText = (body) =>
    reader({
      [pulls]: {
        status: 200,
        body: [
          {
            html_url: 'https://github.com/demo/nucleate.app/pull/4',
            body: preview,
            head: { ref: 'chore/a-fix' },
          },
          { html_url: at, body, head: { ref: 'epic/1-foundations' } },
        ],
      },
    });
  const text = `## Try it and watch it\n\n- **Evidence videos**: ${gallery}\n- **Preview**: ${preview} (demo data)`;

  it('are read from the pull request of that epic, not from another that names the address', async () => {
    expect(await pullRequestNaming(withText(text), 1, preview)).toEqual({
      at,
      shows: `- **Preview**: ${preview} (demo data)`,
    });
    expect(await pullRequestNaming(withText(text), 1, gallery)).toEqual({
      at,
      shows: `- **Evidence videos**: ${gallery}`,
    });
  });

  it('are missing when the text does not name it, or there is no text at all', async () => {
    const missing = `The pull request of Epic 1 does not name ${preview} yet.`;
    expect(await pullRequestNaming(withText(`Videos: ${gallery}`), 1, preview)).toEqual({
      at,
      missing,
    });
    expect(await pullRequestNaming(withText(null), 1, preview)).toEqual({ at, missing });
  });

  it('are missing when the epic has no pull request into main', async () => {
    expect(await pullRequestNaming(withText(text), 2, preview)).toEqual({
      missing: 'GitHub has no pull request into main from the branch of Epic 2.',
    });
  });

  it('are missing, in GitHub’s own words, when the run’s token may not read pull requests, and when GitHub is not reached', async () => {
    // What a run of the checks is answered: its token reads the code and the runs, nothing else.
    const refused = reader({
      [pulls]: { status: 403, body: { message: 'Resource not accessible by integration' } },
    });
    expect(await pullRequestNaming(refused, 1, preview)).toEqual({
      missing:
        'GitHub did not let this machine read the pull requests (status 403: “Resource not accessible by integration”).',
    });
    expect(await pullRequestNaming(notReached, 1, preview)).toEqual({
      missing: 'GitHub could not be reached (no answer).',
    });
  });
});

describe('how a step of a workflow ended on GitHub', () => {
  const step = 'A merge accepts the stories of its epic';
  const runs = '/actions/workflows/acceptance.yml/runs?per_page=10';
  /** @param {number} number @param {string} event @param {string | null} conclusion */
  const run = (number, event, conclusion) => ({
    id: 4470 + number,
    run_number: number,
    name: 'Acceptance',
    path: '.github/workflows/acceptance.yml',
    html_url: `https://github.com/demo/nucleate.app/actions/runs/${4470 + number}`,
    event,
    head_branch: event === 'push' ? 'story/na-17' : 'story/na-18',
    conclusion,
  });
  /** @param {string} name @param {string | null} conclusion @param {string[]} steps */
  const job = (name, conclusion, ...steps) => ({
    id: name.length,
    html_url: '',
    conclusion,
    steps: steps.map((one) => ({ name: one, status: 'completed', conclusion })),
  });
  const left = [job('A merge accepts', 'skipped'), job('A comment returns', 'skipped')];
  const rehearsed = [job('A rehearsal', 'success', 'Set up job', step, 'Complete job'), ...left];
  const jobsOf = (/** @type {number} */ number) => `/actions/runs/${4470 + number}/jobs`;
  /** @param {object[]} jobs */
  const listed = (jobs) => ({ status: 200, body: { jobs } });

  it('is read from the newest run that reached the step', async () => {
    const read = reader({
      [runs]: { status: 200, body: { workflow_runs: [run(3, 'push', 'success')] } },
      [jobsOf(3)]: listed(rehearsed),
    });
    expect(await stepOnGitHub(read, 'acceptance.yml', step)).toEqual({
      at: 'https://github.com/demo/nucleate.app/actions/runs/4473',
      shows: `Run 3, started by a push on story/na-17. The step “${step}” ended in success.`,
    });
  });

  it('passes over a run that left every job out, as a closed pull request of a story starts', async () => {
    const read = reader({
      [runs]: {
        status: 200,
        body: { workflow_runs: [run(4, 'pull_request', 'skipped'), run(3, 'push', 'success')] },
      },
      [jobsOf(4)]: listed([job('A rehearsal', 'skipped'), ...left]),
      [jobsOf(3)]: listed(rehearsed),
    });
    expect(await stepOnGitHub(read, 'acceptance.yml', step)).toMatchObject({
      shows: `Run 3, started by a push on story/na-17. The step “${step}” ended in success.`,
    });
  });

  it('is missing when the step failed, or has not ended', async () => {
    const failed = [job('A rehearsal', 'failure', 'Set up job', step), ...left];
    const running = [job('A rehearsal', null, 'Set up job', step), ...left];
    const withJobs = (/** @type {object[]} */ jobs) =>
      reader({
        [runs]: { status: 200, body: { workflow_runs: [run(3, 'push', null)] } },
        [jobsOf(3)]: listed(jobs),
      });
    expect(await stepOnGitHub(withJobs(failed), 'acceptance.yml', step)).toMatchObject({
      missing: `Run 3, started by a push on story/na-17: the step “${step}” ended in failure.`,
    });
    expect(await stepOnGitHub(withJobs(running), 'acceptance.yml', step)).toMatchObject({
      missing: `Run 3, started by a push on story/na-17: the step “${step}” has not ended yet.`,
    });
  });

  it('is missing, with GitHub’s reason, when GitHub did not start the newest run: an older run that passed is not shown instead', async () => {
    // Run 1 of the workflow, when the account's billing stopped every run.
    const reason =
      "The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings";
    const notStarted = job('A rehearsal', 'failure');
    const read = reader({
      [runs]: {
        status: 200,
        body: { workflow_runs: [run(5, 'push', 'failure'), run(3, 'push', 'success')] },
      },
      [jobsOf(5)]: listed([notStarted, ...left]),
      [jobsOf(3)]: listed(rehearsed),
      [`/check-runs/${notStarted.id}/annotations`]: { status: 200, body: [{ message: reason }] },
    });
    expect(await stepOnGitHub(read, 'acceptance.yml', step)).toEqual({
      at: 'https://github.com/demo/nucleate.app/actions/runs/4475',
      missing: `Run 5, started by a push on story/na-17: GitHub did not start it. GitHub says: “${reason}”`,
    });
  });

  it('is missing when GitHub does not know the workflow, as before its first run, or has no run that reached the step', async () => {
    // What GitHub answers about preview.yml before an epic branch has it.
    expect(await stepOnGitHub(reader({}), 'preview.yml', 'Deploy the preview')).toEqual({
      missing:
        'GitHub has no run of .github/workflows/preview.yml yet: it does not know that workflow.',
    });
    const none = reader({ [runs]: { status: 200, body: { workflow_runs: [] } } });
    expect(await stepOnGitHub(none, 'acceptance.yml', step)).toEqual({
      missing: 'GitHub has no run of .github/workflows/acceptance.yml yet.',
    });
    const onlyLeftOut = reader({
      [runs]: { status: 200, body: { workflow_runs: [run(4, 'pull_request', 'skipped')] } },
      [jobsOf(4)]: listed([job('A rehearsal', 'skipped'), ...left]),
    });
    expect(await stepOnGitHub(onlyLeftOut, 'acceptance.yml', step)).toEqual({
      missing: `None of the 1 newest runs of acceptance.yml reached the step “${step}”.`,
    });
  });

  it('is missing when GitHub refuses or is not reached', async () => {
    const refused = reader({ [runs]: { status: 403, body: { message: 'Forbidden' } } });
    expect(await stepOnGitHub(refused, 'acceptance.yml', step)).toEqual({
      missing:
        'GitHub did not let this machine read the runs of acceptance.yml (status 403: “Forbidden”).',
    });
    expect(await stepOnGitHub(notReached, 'acceptance.yml', step)).toEqual({
      missing: 'GitHub could not be reached (no answer).',
    });
  });
});
