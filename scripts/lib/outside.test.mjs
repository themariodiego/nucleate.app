import { describe, expect, it } from 'vitest';
import { doorOpenedByTheDeploy } from './door-proof.mjs';
import { GitHubNotReached } from './github.mjs';
import {
  actOnGitHub,
  lookedAtWithin,
  pageAsItArrived,
  pullRequestNaming,
  stepOnGitHub,
  verdictOn,
} from './outside.mjs';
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

describe('whether the newest deploy of the preview went in through the demo door with its code', () => {
  // Question Q45. No test can type the code, so the deploy step does, and leaves a line on its job.
  const step = 'Deploy the preview';
  const runs = '/actions/workflows/preview.yml/runs?per_page=10';
  const at = (/** @type {number} */ number) =>
    `https://github.com/demo/nucleate.app/actions/runs/${900 + number}`;
  const run = (/** @type {number} */ number, branch = 'epic/2-chapters-people-and-access') => ({
    id: 900 + number,
    run_number: number,
    html_url: at(number),
    event: 'push',
    head_branch: branch,
    conclusion: 'success',
  });
  const jobsOf = (/** @type {number} */ number) => `/actions/runs/${900 + number}/jobs`;
  const notesOf = (/** @type {number} */ number) => `/check-runs/${number}/annotations`;
  /** A run's one job, which reached the deploy step and ended it so. @param {number} number @param {string | null} conclusion */
  const jobOf = (number, conclusion) => ({
    [jobsOf(number)]: {
      status: 200,
      body: {
        jobs: [
          { id: number, conclusion, steps: [{ name: step, status: 'completed', conclusion }] },
        ],
      },
    },
  });
  const notes = (/** @type {number} */ number, /** @type {string[]} */ ...lines) => ({
    [notesOf(number)]: { status: 200, body: lines.map((message) => ({ message })) },
  });
  const listed = (/** @type {ReturnType<typeof run>[]} */ ...newestFirst) => ({
    [runs]: { status: 200, body: { workflow_runs: newestFirst } },
  });
  const opened =
    'The demo door opened with its code: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again, and 404 for a name that is not in the demo data.';
  const started = (/** @type {number} */ number) =>
    `Run ${number}, started by a push on epic/2-chapters-people-and-access`;
  /** A deploy that went in through the door, with the line it left. @param {number} number */
  const wentIn = (number) => ({ ...jobOf(number, 'success'), ...notes(number, opened) });
  const door = (/** @type {Record<string, Answer>} */ record) =>
    stepOnGitHub(reader(record), 'preview.yml', step, doorOpenedByTheDeploy);

  it('shows the line the deploy step left on the newest run', async () => {
    const read = { ...listed(run(8)), ...jobOf(8, 'success'), ...notes(8, 'Node.js 20.', opened) };

    expect(await door(read)).toEqual({
      at: at(8),
      shows: `${started(8)}. The step “Deploy the preview” ended in success, and says: “${opened}”`,
    });
  });

  it('is not proven by a deploy that says nothing of the door, however well it ended, nor by an older one that did', async () => {
    // The preview is what the newest deploy made of it. A deploy from before the door's code
    // ended in success too, and proves nothing of what is behind the door.
    const read = {
      ...listed(run(9), run(8)),
      ...jobOf(9, 'success'),
      ...notes(9, 'The demo door keeps its code.'),
      ...wentIn(8),
    };

    expect(await door(read)).toEqual({
      at: at(9),
      missing: `${started(9)}: the step “Deploy the preview” ended in success and left no word that it went in through the demo door with the code. Only a deploy that says so proves it.`,
    });
  });

  it('is not proven by an older deploy’s line when the newest run cannot be read: neither its jobs nor its notes', async () => {
    // A listing that GitHub refuses says nothing of the run, least of all that it did not deploy.
    const refused = { status: 502, body: { message: 'Server Error' } };
    const older = { ...listed(run(9), run(8)), ...wentIn(8) };

    expect(await door({ ...older, [jobsOf(9)]: refused })).toEqual({
      at: at(9),
      missing: 'GitHub failed to give the jobs of run 9 (status 502: “Server Error”).',
    });
    expect(await door({ ...older, ...jobOf(9, 'success'), [notesOf(9)]: refused })).toEqual({
      at: at(9),
      missing: 'GitHub failed to give the notes of run 9 (status 502: “Server Error”).',
    });
  });

  it('is read from a run of an epic branch alone: the preview is deployed from no other', async () => {
    // A branch of another name can carry a workflow with a step of this name, and say anything.
    const read = {
      ...listed(run(9, 'chore/says-anything'), run(8)),
      ...wentIn(9),
      ...jobOf(8, 'failure'),
    };

    expect(await door(read)).toEqual({
      at: at(8),
      missing: `${started(8)}: the step “Deploy the preview” ended in failure.`,
    });
    expect(await door({ ...listed(run(9, 'chore/says-anything')), ...wentIn(9) })).toEqual({
      missing: 'None of the 1 newest runs of preview.yml reached the step “Deploy the preview”.',
    });
  });
});

describe('whether GitHub has done an act of acceptance for a person’s own act', () => {
  // The fourth criterion of story 1.5: a merge of an epic's pull request marks its stories Done.
  const step = 'A merge accepts the stories of its epic';
  const merge = {
    workflow: 'acceptance.yml',
    event: 'pull_request',
    job: 'A merge accepts',
    step,
    rehearsal: 'A rehearsal',
    act: 'a merge of an epic’s pull request',
  };
  const started = '/actions/workflows/acceptance.yml/runs?event=pull_request&per_page=20';
  const pushed = '/actions/workflows/acceptance.yml/runs?event=push&per_page=20';
  const at = (/** @type {number} */ number) =>
    `https://github.com/demo/nucleate.app/actions/runs/${4470 + number}`;
  /** @param {number} number @param {string} event @param {string} branch */
  const run = (number, event, branch) => ({
    id: 4470 + number,
    run_number: number,
    name: 'Acceptance',
    path: '.github/workflows/acceptance.yml',
    html_url: at(number),
    event,
    head_branch: branch,
    conclusion: 'success',
  });
  /** @param {number} id @param {string} name @param {string | null} conclusion @param {string[]} steps */
  const job = (id, name, conclusion, ...steps) => ({
    id,
    name,
    html_url: '',
    conclusion,
    steps: steps.map((one) => ({ name: one, status: 'completed', conclusion })),
  });
  const jobsOf = (/** @type {number} */ number) => `/actions/runs/${4470 + number}/jobs`;
  /** @param {object[]} jobs */
  const listed = (jobs) => ({ status: 200, body: { jobs } });
  /** @param {object[]} runs */
  const runs = (...runs) => ({ status: 200, body: { workflow_runs: runs } });
  const notesOf = (/** @type {number} */ id) => `/check-runs/${id}/annotations`;
  /** @param {string[]} messages */
  const notes = (...messages) => ({
    status: 200,
    body: messages.map((message) => ({ annotation_level: 'notice', message })),
  });
  const wrote =
    'Epic 1: NA-13, NA-14, NA-15 and NA-16 are Done under the name of demo-owner, on the branch accept/epic-1.';
  const rehearsed = {
    [pushed]: runs(run(5, 'push', 'story/na-17')),
    [jobsOf(5)]: listed([
      job(51, 'A rehearsal', 'success', 'Set up job', step, 'A comment returns one story'),
      job(52, 'A merge accepts', 'skipped'),
    ]),
    [notesOf(51)]: notes(
      'Epic 1: NA-3 and NA-4 are Done under the name of a-rehearsal, on the branch accept/epic-1.',
    ),
  };
  const onlyARehearsal =
    'Only a rehearsal has run. GitHub has no run of acceptance.yml that a merge of an epic’s pull request started and that wrote the board’s change to a branch. ' +
    `Run 5, a rehearsal started by a push on story/na-17, ended the step “${step}” in success on a demo board: that proves the step on GitHub’s machine, and not the criterion.`;

  it('shows the run that a real merge started, with what its step says it wrote', async () => {
    const read = reader({
      ...rehearsed,
      [started]: runs(run(7, 'pull_request', 'epic/1-foundations')),
      [jobsOf(7)]: listed([
        job(71, 'A merge accepts', 'success', 'Set up job', step, 'Say on the pull request'),
        job(72, 'A rehearsal', 'skipped'),
      ]),
      [notesOf(71)]: notes(wrote),
    });

    const reading = await actOnGitHub(read, merge);
    expect(reading).toEqual({
      at: at(7),
      shows: `Run 7, started by a pull_request on epic/1-foundations. The step “${step}” ended in success, and says, with the person’s name left out: “Epic 1: NA-13, NA-14, NA-15 and NA-16 are Done under the name of the person who merged, on the branch accept/epic-1.”`,
    });
    // The step's line names who merged, and only such a line counts. What is shown is seen by
    // anyone who watches the video: the name, a login on GitHub, is not in it.
    expect(wrote).toContain('under the name of demo-owner,');
    expect(JSON.stringify(reading)).not.toContain('demo-owner');
  });

  it('shows the run that a real comment started, and not the name of who commented', async () => {
    const returns = 'A comment returns one story';
    const comment = {
      workflow: 'acceptance.yml',
      event: 'issue_comment',
      job: 'A comment returns',
      step: returns,
      rehearsal: 'A rehearsal',
      act: 'a comment on an epic’s pull request',
    };
    const read = reader({
      ...rehearsed,
      '/actions/workflows/acceptance.yml/runs?event=issue_comment&per_page=20': runs(
        run(8, 'issue_comment', 'main'),
      ),
      [jobsOf(8)]: listed([job(81, 'A comment returns', 'success', 'Set up job', returns)]),
      [notesOf(81)]: notes(
        'NA-14 is back In Progress, as demo-owner asked, on the branch return/na-14.',
      ),
    });

    const reading = await actOnGitHub(read, comment);
    expect(reading).toEqual({
      at: at(8),
      shows: `Run 8, started by a issue_comment on main. The step “${returns}” ended in success, and says, with the person’s name left out: “NA-14 is back In Progress, as the person who commented asked, on the branch return/na-14.”`,
    });
    expect(JSON.stringify(reading)).not.toContain('demo-owner');
  });

  it('passes over a real run whose line names nobody: the criterion is about a person’s name', async () => {
    const read = reader({
      ...rehearsed,
      [started]: runs(run(7, 'pull_request', 'epic/1-foundations')),
      [jobsOf(7)]: listed([job(71, 'A merge accepts', 'success', step)]),
      [notesOf(71)]: notes(
        'Epic 1: NA-13 is Done under the name of , on the branch accept/epic-1.',
      ),
    });

    expect(await actOnGitHub(read, merge)).toEqual({ at: at(5), missing: onlyARehearsal });
  });

  it('is not satisfied by a rehearsal: it says that only a rehearsal has run, and the criterion is not proven', async () => {
    const read = reader({ ...rehearsed, [started]: runs() });

    expect(await actOnGitHub(read, merge)).toEqual({ at: at(5), missing: onlyARehearsal });
    // A recording of the criterion fails for it, in those words.
    expect(verdictOn('GitHub', { missing: onlyARehearsal }, true).fails).toMatch(
      /^Only a rehearsal has run\. /,
    );
  });

  it('passes over a run that a closed pull request of a story started, whose job was left out', async () => {
    const read = reader({
      ...rehearsed,
      [started]: runs(run(6, 'pull_request', 'story/na-16')),
      [jobsOf(6)]: listed([
        job(61, 'A merge accepts', 'skipped'),
        job(62, 'A rehearsal', 'skipped'),
      ]),
    });

    expect(await actOnGitHub(read, merge)).toEqual({ at: at(5), missing: onlyARehearsal });
  });

  it('passes over a real run that had nothing to do, and so wrote nothing', async () => {
    const read = reader({
      ...rehearsed,
      [started]: runs(run(8, 'pull_request', 'epic/1-foundations')),
      [jobsOf(8)]: listed([job(81, 'A merge accepts', 'success', step)]),
      [notesOf(81)]: notes(),
    });

    expect(await actOnGitHub(read, merge)).toEqual({ at: at(5), missing: onlyARehearsal });
  });

  it('is missing when the newest real run failed at the step: an older one that wrote is not shown instead', async () => {
    const read = reader({
      ...rehearsed,
      [started]: runs(
        run(9, 'pull_request', 'epic/2-chapters-people-and-access'),
        run(7, 'pull_request', 'epic/1-foundations'),
      ),
      [jobsOf(9)]: listed([job(91, 'A merge accepts', 'failure', step)]),
      [jobsOf(7)]: listed([job(71, 'A merge accepts', 'success', step)]),
      [notesOf(71)]: notes(wrote),
    });

    expect(await actOnGitHub(read, merge)).toEqual({
      at: at(9),
      missing: `Run 9, started by a pull_request on epic/2-chapters-people-and-access: the step “${step}” ended in failure.`,
    });
  });

  it('says so when there is not even a rehearsal, when GitHub refuses, and when it is not reached', async () => {
    const nothing = reader({ [started]: runs(), [pushed]: runs() });
    expect(await actOnGitHub(nothing, merge)).toEqual({
      missing:
        'GitHub has no run of acceptance.yml that a merge of an epic’s pull request started and that wrote the board’s change to a branch, and no rehearsal of it either.',
    });
    expect(await actOnGitHub(reader({}), merge)).toEqual({
      missing:
        'GitHub has no run of .github/workflows/acceptance.yml yet: it does not know that workflow.',
    });
    const refused = reader({ [started]: { status: 403, body: { message: 'Forbidden' } } });
    expect(await actOnGitHub(refused, merge)).toEqual({
      missing:
        'GitHub did not let this machine read the runs of acceptance.yml (status 403: “Forbidden”).',
    });
    expect(await actOnGitHub(notReached, merge)).toEqual({
      missing: 'GitHub could not be reached (no answer).',
    });
  });
});

describe('how long a check may look at what is outside its commit', () => {
  const pause = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const notReached = {
    missing:
      'Not reached in time. A check spends no more than 25 seconds of a test on what is outside its commit, however slow that is and however much of it there is.',
  };

  it('is as long as a recording needs: nothing is cut short where the criterion is proven', async () => {
    const look = async () => {
      await pause(20);
      return { shows: 'The gallery lists four stories.' };
    };
    expect(await lookedAtWithin(look, undefined)).toEqual({
      shows: 'The gallery lists four stories.',
    });
  });

  it('answers with what a look found, or lets it fail, when the look ends in time', async () => {
    expect(await lookedAtWithin(() => Promise.resolve(undefined), 1000)).toBeUndefined();
    const failing = () => Promise.reject(new Error('The gallery does not answer.'));
    await expect(lookedAtWithin(failing, 1000)).rejects.toThrow('The gallery does not answer.');
  });

  it('says "not reached" for a look that takes longer, and waits for it no more: a slow gallery never turns a check red', async () => {
    const slow = async () => {
      await pause(200);
      return { shows: 'late' };
    };
    const began = Date.now();

    expect(await lookedAtWithin(slow, 20)).toEqual(notReached);
    expect(Date.now() - began).toBeLessThan(150);
  });

  it('does not even begin a look when the time is used up', async () => {
    let begun = false;
    const look = () => {
      begun = true;
      return Promise.resolve(undefined);
    };

    expect(await lookedAtWithin(look, 0)).toEqual(notReached);
    expect(begun).toBe(false);
  });

  it('lets a look that was left behind fail in silence, later, without bringing anything down', async () => {
    /** @type {unknown[]} */
    const unhandled = [];
    const note = (/** @type {unknown} */ reason) => unhandled.push(reason);
    process.on('unhandledRejection', note);
    const failsLate = async () => {
      await pause(30);
      throw new Error('The page was closed.');
    };

    expect(await lookedAtWithin(failsLate, 5)).toEqual(notReached);
    await pause(60);
    process.off('unhandledRejection', note);
    expect(unhandled).toEqual([]);
  });
});

describe('whether a page arrived as the app sent it', () => {
  const at = `${preview}/`;
  // The preview's first page as a browser was sent it on 21 November 2026. The last line of its
  // body is Cloudflare's, with its numbers and the site's token taken out: the app did not send it.
  const cloudflares = `<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js/v0" integrity="sha512-demo" data-cf-beacon='{"version":"2024.11.0","token":"demo","r":1,"spa":2}' crossorigin="anonymous"></script>`;
  /** @param {string} added what stands in the page after the app's own last line */
  const page = (added = '') => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>nucleate.app</title>
    <script type="module" crossorigin src="/assets/index-CjjugyrF.js"></script>
    <link rel="stylesheet" crossorigin href="/assets/index-Z107Vd5E.css">
  </head>
  <body>
    <div id="root"></div>
  ${added}</body>
</html>`;
  const asked = `${at}, asked for as a browser asks,`;
  const kept = 'public, max-age=0, must-revalidate';

  it('shows the page’s own script, and what the page was sent with, when nothing was added', () => {
    expect(pageAsItArrived({ at, html: page(), cacheControl: `${kept}, no-transform` })).toEqual({
      at,
      shows: `${asked} holds no script but its own: /assets/index-CjjugyrF.js. It was sent with Cache-Control: ${kept}, no-transform.`,
    });
  });

  it('is missing when a script from another origin was added, and says that the page did not forbid it', () => {
    expect(pageAsItArrived({ at, html: page(cloudflares), cacheControl: kept })).toEqual({
      at,
      missing: `${asked} holds what the app did not send: a script from https://static.cloudflareinsights.com. It was sent with Cache-Control: ${kept}, which does not forbid changing a page on the way: what is deployed there does not say no-transform yet.`,
    });
  });

  it('says so when the page forbade it and was changed all the same: the word alone is then not enough', () => {
    expect(
      pageAsItArrived({ at, html: page(cloudflares), cacheControl: `${kept}, No-Transform` }),
    ).toEqual({
      at,
      missing: `${asked} holds what the app did not send: a script from https://static.cloudflareinsights.com. It was sent with Cache-Control: ${kept}, No-Transform, which forbids changing a page on the way, and it was changed all the same.`,
    });
  });

  it('takes a script by where it is loaded from, however its address is written', () => {
    const own = `<script src='${preview}/assets/more.js'></script><script src=/assets/bare.js></script>`;
    expect(pageAsItArrived({ at, html: page(own), cacheControl: kept })).toEqual({
      at,
      shows: `${asked} holds no script but its own: /assets/index-CjjugyrF.js, /assets/more.js, /assets/bare.js. It was sent with Cache-Control: ${kept}.`,
    });
    const elsewhere = '<SCRIPT async SRC="//static.cloudflareinsights.com/beacon.min.js"></SCRIPT>';
    expect(pageAsItArrived({ at, html: page(elsewhere), cacheControl: kept })).toEqual({
      at,
      missing: `${asked} holds what the app did not send: a script from https://static.cloudflareinsights.com. It was sent with Cache-Control: ${kept}, which does not forbid changing a page on the way: what is deployed there does not say no-transform yet.`,
    });
  });

  it('is missing when a script is written into the page: the app writes none, so it was added', () => {
    const written = '<script>window.added = true</script>';
    expect(pageAsItArrived({ at, html: page(written), cacheControl: undefined })).toEqual({
      at,
      missing: `${asked} holds what the app did not send: a script written into the page. It was sent without a Cache-Control, which does not forbid changing a page on the way: what is deployed there does not say no-transform yet.`,
    });
  });

  it('is missing when the page holds no script at all: a check that reads nothing proves nothing', () => {
    const html = '<!doctype html><title>Not found</title><p>Nothing here.</p>';
    expect(pageAsItArrived({ at, html, cacheControl: 'no-store' })).toEqual({
      at,
      missing: `${asked} holds no script at all: it is not a page of the app, or this check no longer knows how to read one.`,
    });
  });
});
