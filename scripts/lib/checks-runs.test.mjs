import { describe, expect, it } from 'vitest';
import { aFinishedRun, everyCheckRan, resultOf, runsPath } from './checks-runs.mjs';
import { checks } from './checks-workflow.mjs';

/**
 * @import { Answer, Read, Run, Step } from './checks-runs.mjs'
 */

/** @param {number} number @param {string} conclusion @param {string} [branch] @returns {Run} */
const run = (number, conclusion, branch = 'story/na-20') => ({
  id: number * 1000,
  run_number: number,
  name: 'Checks',
  path: '.github/workflows/checks.yml',
  event: 'pull_request',
  conclusion,
  head_branch: branch,
});

/** The steps of a run in which every check up to `last` ran, and that one ended so. @returns {Step[]} */
const steps = (last = 'Browser tests', conclusion = 'success') =>
  checks.slice(0, checks.indexOf(last) + 1).map((name) => ({
    name,
    status: 'completed',
    conclusion: name === last ? conclusion : 'success',
  }));

/**
 * GitHub with these runs on it, as it lists them by status. Asked for anything else, it has none.
 * @param {Record<string, { run: Run, steps: Step[] }[]>} byStatus
 * @returns {Read}
 */
function gitHubWith(byStatus) {
  /** @type {Map<string, Answer>} */
  const answers = new Map();
  for (const [status, listed] of Object.entries(byStatus)) {
    const body = { workflow_runs: listed.map((one) => one.run) };
    answers.set(runsPath(`status=${status}`), { status: 200, body });
    for (const one of listed) {
      const job = { id: one.run.id + 1, html_url: '', steps: one.steps };
      answers.set(`/actions/runs/${one.run.id}/jobs`, { status: 200, body: { jobs: [job] } });
    }
  }
  return (path) =>
    Promise.resolve(answers.get(path) ?? { status: 404, body: { message: 'Not Found' } });
}

describe('a finished run that shows the checks at work', () => {
  const passed = { run: run(11, 'success'), steps: steps() };
  const ended = (/** @type {number} */ number) => ({
    run: run(number, 'cancelled'),
    steps: steps('Types', 'cancelled'),
  });
  const tenEndedByANewerPush = Array.from({ length: 10 }, (_, at) => ended(21 - at));

  it('is found behind ten runs in a row that a newer push ended', async () => {
    const read = gitHubWith({
      completed: tenEndedByANewerPush,
      success: [passed],
      failure: [],
    });
    expect((await aFinishedRun(read, 'story/na-20'))?.run.run_number).toBe(11);
  });

  it('is of this branch’s own pull request first, then the newest of another', async () => {
    const ofAnother = { run: run(14, 'success', 'story/na-21'), steps: steps() };
    const read = gitHubWith({ success: [ofAnother, passed], failure: [] });
    expect((await aFinishedRun(read, 'story/na-20'))?.run.run_number).toBe(11);
    expect((await aFinishedRun(read, 'story/na-22'))?.run.run_number).toBe(14);
  });

  it('may have failed, as long as every check ran: a run that failed in its lint is not one', async () => {
    const inBrowserTests = { run: run(8, 'failure'), steps: steps('Browser tests', 'failure') };
    const inLint = { run: run(9, 'failure'), steps: steps('Lint', 'failure') };
    const read = gitHubWith({ success: [], failure: [inLint, inBrowserTests] });
    expect((await aFinishedRun(read, 'story/na-20'))?.run.run_number).toBe(8);
    expect(await aFinishedRun(gitHubWith({ success: [], failure: [inLint] }), 'main')).toBe(
      undefined,
    );
  });
});

describe('whether every check ran in a run', () => {
  it('says how each check ended, and that one is running or did not run', () => {
    const running = [...steps('Backlog check and budgets')];
    running.push({ name: 'Browser tests', status: 'in_progress', conclusion: null });
    expect(resultOf(running, 'Lint')).toBe('success');
    expect(resultOf(running, 'Browser tests')).toBe('running');
    expect(resultOf(steps('Types'), 'Database')).toBe('not run');
  });

  it('takes running browser tests for run only from inside that very run', () => {
    const running = [...steps('Backlog check and budgets')];
    running.push({ name: 'Browser tests', status: 'in_progress', conclusion: null });
    expect(everyCheckRan(running, true)).toBe(true);
    expect(everyCheckRan(running)).toBe(false);
    expect(everyCheckRan(steps())).toBe(true);
    expect(everyCheckRan(steps('Database'))).toBe(false);
  });
});
