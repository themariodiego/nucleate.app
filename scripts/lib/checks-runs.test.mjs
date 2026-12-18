import { describe, expect, it } from 'vitest';
import { aFinishedRun, everyCheckRan, jobsPath, resultOf, runsPath } from './checks-runs.mjs';
import { browserShards, browserTests, checks } from './checks-workflow.mjs';

/**
 * @import { Answer, Job, Read, Run, Step } from './checks-runs.mjs'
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
 * @param {Record<string, { run: Run, steps?: Step[], jobs?: Job[] }[]>} byStatus
 * @returns {Read}
 */
function gitHubWith(byStatus) {
  /** @type {Map<string, Answer>} */
  const answers = new Map();
  for (const [status, listed] of Object.entries(byStatus)) {
    const body = { workflow_runs: listed.map((one) => one.run) };
    answers.set(runsPath(`status=${status}`), { status: 200, body });
    for (const one of listed) {
      const jobs = one.jobs ?? [{ id: one.run.id + 1, html_url: '', steps: one.steps ?? [] }];
      answers.set(jobsPath(one.run.id), { status: 200, body: { jobs } });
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

  it('aggregates sharded browser test steps across all ten shards', () => {
    const stage1 = steps('Backlog check and budgets');
    /** @param {Partial<Step>[]} shards */
    const withShards = (shards) => [
      ...stage1,
      ...shards.map((shard) => ({
        name: browserTests,
        status: shard.status ?? 'completed',
        conclusion: shard.conclusion ?? null,
      })),
    ];

    // Running while some shards succeeded (or even failed) and another is still in progress.
    const someRunning = withShards([
      ...Array.from({ length: 8 }, () => ({ conclusion: 'success' })),
      { status: 'in_progress', conclusion: null },
      { status: 'queued', conclusion: null },
    ]);
    expect(resultOf(someRunning, browserTests)).toBe('running');
    expect(everyCheckRan(someRunning, true)).toBe(true);
    expect(everyCheckRan(someRunning, false)).toBe(false);

    const failedWhileRunning = withShards([
      { conclusion: 'failure' },
      { status: 'in_progress', conclusion: null },
    ]);
    expect(resultOf(failedWhileRunning, browserTests)).toBe('running');

    // Running between finished and still-queued shards.
    const betweenShards = withShards([
      { conclusion: 'success' },
      { status: 'queued', conclusion: null },
    ]);
    expect(resultOf(betweenShards, browserTests)).toBe('running');

    // Not run when every shard is still queued.
    const allQueued = withShards(
      Array.from({ length: browserShards }, () => ({ status: 'queued', conclusion: null })),
    );
    expect(resultOf(allQueued, browserTests)).toBe('not run');

    // Failure when 1 of 10 shards fails or times out and the rest succeed.
    const oneFailed = withShards([
      ...Array.from({ length: 9 }, () => ({ conclusion: 'success' })),
      { conclusion: 'failure' },
    ]);
    expect(resultOf(oneFailed, browserTests)).toBe('failure');
    expect(everyCheckRan(oneFailed)).toBe(true);

    const oneTimedOut = withShards([
      ...Array.from({ length: 9 }, () => ({ conclusion: 'success' })),
      { conclusion: 'timed_out' },
    ]);
    expect(resultOf(oneTimedOut, browserTests)).toBe('failure');
    expect(everyCheckRan(oneTimedOut)).toBe(true);

    // Cancelled or skipped shards do not count as every check having run.
    const oneCancelled = withShards([
      ...Array.from({ length: 9 }, () => ({ conclusion: 'success' })),
      { conclusion: 'cancelled' },
    ]);
    expect(resultOf(oneCancelled, browserTests)).toBe('cancelled');
    expect(everyCheckRan(oneCancelled)).toBe(false);

    const oneSkipped = withShards([
      ...Array.from({ length: 9 }, () => ({ conclusion: 'success' })),
      { conclusion: 'skipped' },
    ]);
    expect(resultOf(oneSkipped, browserTests)).toBe('skipped');
    expect(everyCheckRan(oneSkipped)).toBe(false);

    // Success only when all 10 shards succeed.
    const allPassed = withShards(
      Array.from({ length: browserShards }, () => ({ conclusion: 'success' })),
    );
    expect(resultOf(allPassed, browserTests)).toBe('success');
    expect(everyCheckRan(allPassed)).toBe(true);
  });

  it('finds a finished sharded run split across Stage 1, ten browser shards and Checks', async () => {
    const sharded = run(42, 'failure');
    /** @type {Job[]} */
    const jobs = [
      {
        id: sharded.id + 1,
        name: 'Lint and types',
        html_url: '',
        steps: [
          { name: 'Lint', status: 'completed', conclusion: 'success' },
          { name: 'Types', status: 'completed', conclusion: 'success' },
        ],
      },
      {
        id: sharded.id + 2,
        name: 'Unit and worker tests',
        html_url: '',
        steps: [{ name: 'Unit and worker tests', status: 'completed', conclusion: 'success' }],
      },
      {
        id: sharded.id + 3,
        name: 'Database, backlog and budgets',
        html_url: '',
        steps: [
          { name: 'Database', status: 'completed', conclusion: 'success' },
          { name: 'Backlog check and budgets', status: 'completed', conclusion: 'success' },
        ],
      },
      ...Array.from({ length: browserShards }, (_, index) => ({
        id: sharded.id + 10 + index,
        name: `Browser tests (${index + 1} of ${browserShards})`,
        html_url: '',
        steps: [
          {
            name: browserTests,
            status: 'completed',
            conclusion: index === 2 ? 'failure' : 'success',
          },
        ],
      })),
      {
        id: sharded.id + 30,
        name: 'Checks',
        html_url: '',
        steps: [
          {
            name: 'Require every check job to succeed',
            status: 'completed',
            conclusion: 'failure',
          },
        ],
      },
    ];
    const read = gitHubWith({ success: [], failure: [{ run: sharded, jobs }] });
    const found = await aFinishedRun(read, 'story/na-20');
    expect(found?.run.run_number).toBe(42);
    expect(resultOf(found?.steps ?? [], browserTests)).toBe('failure');
  });
});
