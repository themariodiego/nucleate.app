import { writeFile } from 'node:fs/promises';
import { crc32 } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { jobsPath } from './checks-runs.mjs';
import {
  failedRunOnGitHub,
  readerUntil,
  reportOfOpening,
  traceAndScreenshot,
  verdictOn,
} from './failed-run.mjs';
import { jobLogEntry } from './job-log.mjs';
import { GitHubNotReached } from './github.mjs';

/**
 * @import { Answer, Artifact, Job, Read, Run } from './checks-runs.mjs'
 * @import { Open, Opening } from './failed-run.mjs'
 */

// GitHub's answers, recorded. The run that failed as a failed run should is run 8 of this
// repository, of 20 November 2026: one browser test failed, and left a screenshot and a trace. The
// two logs of runs that failed otherwise are what Playwright 1.63 printed on a builder's machine,
// with the project's reporters and `CI=true`, for a spec that was left with `.only` and for a test
// that opens a browser of its own and fails.

const folder = 'na-14-AC1-the-components-p-07c21-orb-in-the-Nucleate-palette-verify';
const left = { trace: `${folder}/trace.zip`, screenshot: `${folder}/test-failed-1.png` };
// A log names both from the checkout's folder.
const named = {
  trace: `test-results/${left.trace}`,
  screenshot: `test-results/${left.screenshot}`,
};
const ownBrowser = 'na-14-A-window-that-loses-focus-is-not-the-keyboard-verify';

/** A log as GitHub hands it over: each line after the moment it was written. */
const log = (/** @type {string} */ text) =>
  text
    .split('\n')
    .map((line) => `2026-11-20T13:46:06.3770012Z ${line}`)
    .join('\n');

const aTestFailed = log(`Running 35 tests using 1 worker

  ✓   1 [verify] › e2e/na-13.spec.ts:16:1 › AC1: after app:setup and dev on a fresh clone (14.8s)

  1) [verify] › e2e/na-14.spec.ts:117:1 › AC1: the components page shows buttons

    Error: expect(locator).toBeVisible() failed

    attachment #1: screenshot (image/png) ──────────────────────────────────────────
    ${named.screenshot}
    ────────────────────────────────────────────────────────────────────────────────

    Error Context: test-results/${folder}/error-context.md

    attachment #3: trace (application/zip) ─────────────────────────────────────────
    ${named.trace}
    Usage:

        pnpm exec playwright show-trace ${named.trace}

    ────────────────────────────────────────────────────────────────────────────────

  1 failed
    [verify] › e2e/na-14.spec.ts:117:1 › AC1: the components page shows buttons
  34 passed (4.1m)
 ELIFECYCLE  Command failed with exit code 1.
##[error]Process completed with exit code 1.`);

const stoppedBeforeAnyTest = log(`> playwright test --project=verify --project=phone

Error: item focused with '.only' is not allowed due to the 'forbidOnly' option in 'playwright.config.ts': "e2e/na-20.spec.ts left with only"

   at na-20.spec.ts:2

 ELIFECYCLE  Command failed with exit code 1.
##[error]Process completed with exit code 1.`);

const noScreenshotLeft = log(`Running 35 tests using 1 worker

  1) [verify] › e2e/na-14.spec.ts:1062:3 › A window that loses focus is not the keyboard leaving the toast

    Error: expect(locator).toBeVisible() failed

    Error Context: test-results/${ownBrowser}/error-context.md

    attachment #2: trace (application/zip) ─────────────────────────────────────────
    test-results/${ownBrowser}/trace.zip
    Usage:

        pnpm exec playwright show-trace test-results/${ownBrowser}/trace.zip

    ────────────────────────────────────────────────────────────────────────────────

  1 failed
    [verify] › e2e/na-14.spec.ts:1062:3 › A window that loses focus is not the keyboard leaving the toast
  34 passed (4.1m)
 ELIFECYCLE  Command failed with exit code 1.`);

// What the artifact of each of the three holds. A run a test started itself lies deeper.
const inner = 'na-16-AC2-when-a-check-fails-verify/failed/na-16-A-browser-test-that-fails-verify';
const bothFiles = ['results.json', `${inner}/trace.zip`, `${folder}/error-context.md`];
bothFiles.push(left.screenshot, left.trace);
const onlyTheReport = ['results.json'];
const traceAlone = ['results.json', `${ownBrowser}/error-context.md`, `${ownBrowser}/trace.zip`];

/** @param {number} number @param {string} [conclusion] @returns {Run} */
const run = (number, conclusion = 'failure') => ({
  id: number * 1000,
  run_number: number,
  name: 'Checks',
  path: '.github/workflows/checks.yml',
  event: 'pull_request',
  conclusion,
  head_branch: 'story/na-20',
});

/** The job of a run, with the step that failed in it. @param {Run} of @param {string} [failed] @returns {Job} */
const job = (of, failed) => ({
  id: of.id + 1,
  html_url: `https://github.com/demo/nucleate.app/actions/runs/${of.id}/job/${of.id + 1}`,
  steps: ['Lint', 'Types', 'Browser tests'].map((name) => ({
    name,
    status: 'completed',
    conclusion: name === failed ? 'failure' : 'success',
  })),
});

/** GitHub's record of the artifact of a run. @param {Run} of @param {Partial<Artifact>} [as] @returns {Artifact} */
const artifact = (of, as = {}) => ({
  id: of.id + 2,
  name: 'browser-test-results',
  size_in_bytes: 1_200_000,
  expired: false,
  expires_at: '2026-11-27T13:46:06Z',
  ...as,
});

/**
 * A run as recorded: GitHub's answers about it, and what fetching its artifact comes to.
 * @typedef {{ run: Run, failed?: string, log?: string, jobs?: { job: Job, log?: string }[], artifacts?: Artifact[], opening?: Opening, openings?: Record<number, Opening> }} Recorded
 */

/** A run in which a browser test failed. @param {number} number @param {Partial<Recorded>} [as] @returns {Recorded} */
const failedInBrowserTests = (number, as = {}) => ({
  run: run(number),
  failed: 'Browser tests',
  log: aTestFailed,
  artifacts: [artifact(run(number))],
  opening: { files: bothFiles },
  ...as,
});

const run8 = failedInBrowserTests(8);
const stopped = failedInBrowserTests(13, {
  log: stoppedBeforeAnyTest,
  opening: { files: onlyTheReport },
});
const withoutScreenshot = failedInBrowserTests(14, {
  log: noScreenshotLeft,
  opening: { files: traceAlone },
});
const notHandedOver = failedInBrowserTests(15, {
  opening: {
    refused: 'GitHub no longer has, or never had, the artifact of the failed run (status 410).',
  },
});
const store = 'productionresultssa31.blob.core.windows.net';

/** The runs path GitHub is asked for. @param {string} result */
const runsWith = (result) =>
  `/actions/workflows/checks.yml/runs?event=pull_request&per_page=10&status=${result}`;

/**
 * GitHub with these runs on it, newest first: a reader of its recorded answers, and the fetching
 * of an artifact. Anything not recorded, it no longer has.
 * @param {{ failed?: Recorded[], passed?: Recorded[] }} runs
 * @returns {{ read: Read, open: Open }}
 */
function gitHubWith({ failed = [], passed = [] }) {
  /** @type {Map<string, Answer>} */
  const answers = new Map([
    [runsWith('failure'), { status: 200, body: { workflow_runs: failed.map((r) => r.run) } }],
    [runsWith('success'), { status: 200, body: { workflow_runs: passed.map((r) => r.run) } }],
  ]);
  /** @type {Map<number, Opening>} */
  const openings = new Map();
  for (const recorded of [...failed, ...passed]) {
    const { id } = recorded.run;
    const jobEntries = recorded.jobs ?? [
      { job: job(recorded.run, recorded.failed), log: recorded.log ?? '' },
    ];
    answers.set(jobsPath(id), {
      status: 200,
      body: { jobs: jobEntries.map((entry) => entry.job) },
    });
    for (const entry of jobEntries) {
      answers.set(`/actions/jobs/${entry.job.id}/logs`, { status: 200, body: entry.log ?? '' });
    }
    const artifacts = recorded.artifacts ?? [];
    answers.set(`/actions/runs/${id}/artifacts`, { status: 200, body: { artifacts } });
    for (const kept of artifacts) {
      openings.set(kept.id, recorded.openings?.[kept.id] ?? recorded.opening ?? { files: [] });
    }
  }
  return {
    read: (path) =>
      Promise.resolve(answers.get(path) ?? { status: 404, body: { message: 'Not Found' } }),
    open: ({ id }) =>
      Promise.resolve(openings.get(id) ?? { refused: 'GitHub never had this artifact.' }),
  };
}

/** A passed run whose log says what its second test wrote. @param {number} number @param {string} wrote @returns {Recorded} */
const passedAndWrote = (number, wrote) => ({
  run: run(number, 'success'),
  log: log(`  ✓  28 [verify] › e2e/na-16.spec.ts › AC1 (1.1s)\n${wrote}\n  35 passed (4.4m)`),
});

describe('the trace of a failed test and the screenshot beside it', () => {
  it('are found at the top of the results folder, not in a run that a test started itself', () => {
    expect(traceAndScreenshot(bothFiles)).toEqual(left);
  });

  it('are of one test: a trace alone is passed by for a trace with a screenshot beside it', () => {
    expect(traceAndScreenshot([...traceAlone, ...bothFiles])).toEqual(left);
  });

  it('are nothing when no trace has a screenshot beside it', () => {
    expect(traceAndScreenshot(traceAlone)).toBeUndefined();
    expect(traceAndScreenshot(onlyTheReport)).toBeUndefined();
  });
});

it('selects only one complete root log matching the job name exactly', () => {
  const entries = [
    '0_Checks.txt',
    '1_Other Checks.txt',
    '4_Browser tests (3 of 10).txt',
    'Checks/2_Checks.txt',
  ];
  expect(jobLogEntry(entries, 'Checks')).toBe('0_Checks.txt');
  expect(jobLogEntry(entries, 'Browser tests (3 of 10)')).toBe('4_Browser tests (3 of 10).txt');
  expect(jobLogEntry(entries, 'Browser tests (3/10)')).toBeUndefined();
  expect(jobLogEntry([...entries, '3_Checks.txt'], 'Checks')).toBeUndefined();
  expect(jobLogEntry(entries, 'Check*')).toBeUndefined();
  expect(jobLogEntry(['Checks/2_Checks.txt'], 'Checks')).toBeUndefined();
});

describe('which failed run is opened', () => {
  it('is the newest in which a browser test failed and left both: its log, then its artifact', async () => {
    const found = await failedRunOnGitHub(gitHubWith({ failed: [run8] }));
    expect(found.toOpen).toMatchObject({ run: run8.run, named, holds: left });
    expect(found.toOpen?.counted[0]).toBe('  1 failed');
    expect(found.toOpen?.counted[1]).toContain('AC1: the components page shows buttons');
    expect(found.passedOver).toEqual([]);
    expect(verdictOn(found, true).fails).toBeUndefined();
  });

  it('is not a run that failed before its browser tests', async () => {
    const inLint = { run: run(9), failed: 'Lint' };
    const found = await failedRunOnGitHub(gitHubWith({ failed: [inLint, run8] }));
    expect(found.toOpen?.run.run_number).toBe(8);
    expect(found.passedOver).toEqual([]);
  });

  // Must-fix 1 of the first review. Each of these three is a failed run that keeps an artifact,
  // and none shows a failed browser test with its screenshot and its trace.
  it('is not a run that stopped before any test ran: the one before it is opened', async () => {
    const found = await failedRunOnGitHub(gitHubWith({ failed: [stopped, run8] }));
    expect(found.toOpen?.run.run_number).toBe(8);
    expect(found.passedOver).toEqual([
      'Run 13 stopped before any test ran: its log counts no failed test.',
    ]);
  });

  it('is not a run whose only failed test left no screenshot', async () => {
    const found = await failedRunOnGitHub(gitHubWith({ failed: [withoutScreenshot, run8] }));
    expect(found.toOpen?.run.run_number).toBe(8);
    expect(found.passedOver).toEqual([
      'Run 14 failed in a test that left no screenshot beside its trace.',
    ]);
  });

  it('is not a run whose artifact GitHub lists and no longer hands over', async () => {
    const found = await failedRunOnGitHub(gitHubWith({ failed: [notHandedOver, run8] }));
    expect(found.toOpen?.run.run_number).toBe(8);
    expect(found.passedOver).toEqual([expect.stringMatching(/^Run 15: .*\(status 410\)/)]);
  });

  it.each([
    ['stopped before any test ran', stopped],
    ['left no screenshot', withoutScreenshot],
    ['keeps an artifact GitHub no longer hands over', notHandedOver],
  ])(
    'cannot turn a run of the checks red when the only failed run %s',
    async (_, theOnlyFailedRun) => {
      const found = await failedRunOnGitHub(gitHubWith({ failed: [theOnlyFailedRun] }));
      expect(found.toOpen?.holds).toBeUndefined();
      expect(verdictOn(found, true).fails).toBeUndefined();
      expect(verdictOn(found, false).fails).toBeUndefined();
      expect(verdictOn(found, true).said).toContain('Not proven');
    },
  );

  it('says so, and fails nothing in a run of the checks, when GitHub does not give the failed runs', async () => {
    /** @type {Read} */
    const read = () => Promise.resolve({ status: 503, body: { message: 'Service Unavailable' } });
    const found = await failedRunOnGitHub({ ...gitHubWith({}), read });
    expect(found.unread).toContain('status 503');
    expect(verdictOn(found, true).fails).toBeUndefined();
    expect(verdictOn(found, true).said).toContain('status 503');
    expect(verdictOn(found, false).fails).toContain('status 503');
  });

  it('says so, and fails nothing in a run of the checks, when GitHub is not reached', async () => {
    /** @type {Read} */
    const read = () => Promise.reject(new GitHubNotReached('GitHub could not be reached.'));
    const found = await failedRunOnGitHub({ ...gitHubWith({}), read });
    expect(found.unread).toBe('GitHub could not be reached.');
    expect(verdictOn(found, true).fails).toBeUndefined();
    expect(verdictOn(found, false).fails).toBe('GitHub could not be reached.');
  });
});

// Must-fix 2 of the first review. A builder's cloud session reaches GitHub and not the store
// GitHub keeps an artifact's file in.
describe('an artifact this machine cannot open', () => {
  const unopened = { ...run8, opening: { storeNotReached: store } };
  const [itsArtifact] = run8.artifacts ?? [];
  if (!itsArtifact) throw new Error('Run 8 is recorded with an artifact.');
  const report = reportOfOpening({ run: run8.run, artifact: itsArtifact, holds: left });

  it('counts as opened where a run on GitHub wrote that it opened this very artifact', async () => {
    const run12 = passedAndWrote(12, report);
    const found = await failedRunOnGitHub(gitHubWith({ failed: [unopened], passed: [run12] }));
    expect(found.toOpen).toMatchObject({ run: run8.run, notOpened: store });
    expect(found.toOpen?.reported).toMatchObject({ run: run12.run, holds: left });
    expect(found.toOpen?.holds).toBeUndefined();
    expect(verdictOn(found, false).fails).toBeUndefined();
    expect(verdictOn(found, false).said).toContain('Run 12 on GitHub opened it');
  });

  it('fails outside a run of the checks when no run has written that it opened it', async () => {
    const run12 = passedAndWrote(12, 'AC2 found no failed run to open on GitHub.');
    const found = await failedRunOnGitHub(gitHubWith({ failed: [unopened], passed: [run12] }));
    expect(found.toOpen).toMatchObject({ run: run8.run, notOpened: store });
    expect(found.toOpen?.reported).toBeUndefined();
    expect(verdictOn(found, false).fails).toMatch(/no run of the checks has .* opening it/);
  });

  it('does not take a report about another artifact of the same run for one about this', async () => {
    const earlierAttempt = { ...itsArtifact, id: itsArtifact.id + 7 };
    const ofAnother = reportOfOpening({ run: run8.run, artifact: earlierAttempt, holds: left });
    const run12 = passedAndWrote(12, ofAnother);
    const found = await failedRunOnGitHub(gitHubWith({ failed: [unopened], passed: [run12] }));
    expect(found.toOpen?.reported).toBeUndefined();
    expect(verdictOn(found, false).fails).toBeDefined();
  });

  it('does not take a report that names no screenshot beside the trace', async () => {
    const run12 = passedAndWrote(12, report.replace(left.screenshot, ''));
    const found = await failedRunOnGitHub(gitHubWith({ failed: [unopened], passed: [run12] }));
    expect(found.toOpen?.reported).toBeUndefined();
    expect(verdictOn(found, false).fails).toBeDefined();
  });

  it('is said and fails nothing inside a run of the checks: the other run is not its change', async () => {
    const found = await failedRunOnGitHub(gitHubWith({ failed: [unopened] }));
    const verdict = verdictOn(found, true);
    expect(verdict.fails).toBeUndefined();
    expect(verdict.said).toContain('Not proven in this run');
  });

  it('is passed over for an older failed run whose artifact a run did report opening', async () => {
    const newer = failedInBrowserTests(20, { opening: { storeNotReached: store } });
    const run21 = passedAndWrote(21, report);
    const found = await failedRunOnGitHub(
      gitHubWith({ failed: [newer, unopened], passed: [run21] }),
    );
    expect(found.toOpen).toMatchObject({ run: run8.run, reported: { run: run21.run } });
    expect(found.passedOver).toEqual([expect.stringMatching(/^Run 20: .*no run .* opening it/)]);
    expect(verdictOn(found, false).fails).toBeUndefined();
  });
});

// The artifact of the one failed run is kept until 27 November 2026.
describe('when GitHub keeps no artifact of a failed run any more', () => {
  it('still opens the log, says the artifact is gone, and says what is not proven', async () => {
    const expired = { ...run8, artifacts: [artifact(run8.run, { expired: true })] };
    for (const lapsed of [expired, { ...run8, artifacts: [] }]) {
      const found = await failedRunOnGitHub(gitHubWith({ failed: [lapsed] }));
      expect(found.toOpen).toMatchObject({ run: run8.run, named });
      expect(found.toOpen?.gone).toBe('GitHub no longer keeps its artifact.');
      for (const inARun of [true, false]) {
        const verdict = verdictOn(found, inARun);
        expect(verdict.fails).toBeUndefined();
        expect(verdict.said).toContain('Its log was opened');
        expect(verdict.said).toContain('GitHub no longer keeps its artifact');
        expect(verdict.said).toContain('Not proven today');
      }
    }
  });

  it('says how many failed runs it read when none shows a failed browser test', async () => {
    const inLint = { run: run(9), failed: 'Lint' };
    const found = await failedRunOnGitHub(gitHubWith({ failed: [inLint] }));
    expect(found).toMatchObject({ failedRuns: 1, passedOver: [] });
    expect(found.toOpen).toBeUndefined();
    const verdict = verdictOn(found, false);
    expect(verdict.fails).toBeUndefined();
    expect(verdict.said).toContain('(1 read)');
    expect(verdict.said).toContain('Not proven today');
  });
});

// A run of the checks reads another run's evidence inside a test with a limit of its own.
describe('a reader with a time limit', () => {
  it('gives each request only the time that is left', async () => {
    /** @type {(number | undefined)[]} */
    const limits = [];
    const read = readerUntil((_, options) => {
      limits.push(options?.within);
      return Promise.resolve({ status: 200, body: {} });
    }, Date.now() + 5_000);
    await read('/actions/runs');
    expect(limits[0]).toBeGreaterThan(0);
    expect(limits[0]).toBeLessThanOrEqual(5_000);
  });

  it('stops asking when the time is over, which fails nothing in a run of the checks', async () => {
    const { read, open } = gitHubWith({ failed: [run8] });
    const found = await failedRunOnGitHub({ read: readerUntil(read, Date.now() - 1), open });
    expect(found.unread).toBe('Reading GitHub took longer than the test gives it.');
    expect(verdictOn(found, true).fails).toBeUndefined();
    expect(verdictOn(found, false).fails).toBeDefined();
  });
});

describe('sharded runs and artifacts', () => {
  /** @param {Run} of @param {number} shard @param {string} conclusion @returns {Job} */
  const shardJob = (of, shard, conclusion = 'success') => ({
    id: of.id + 10 + shard,
    name: `Browser tests (${shard} of 10)`,
    html_url: `https://github.com/demo/nucleate.app/actions/runs/${of.id}/job/${of.id + 10 + shard}`,
    steps: [{ name: 'Browser tests', status: 'completed', conclusion }],
  });

  it('prefers the failed shard’s artifact (`browser-test-results-shard-<n>`) over another shard’s', async () => {
    const sharded = run(42);
    const shard1Artifact = artifact(sharded, {
      id: sharded.id + 101,
      name: 'browser-test-results-shard-1',
    });
    const shard3Artifact = artifact(sharded, {
      id: sharded.id + 103,
      name: 'browser-test-results-shard-3',
    });
    const recorded = {
      run: sharded,
      jobs: [
        {
          job: {
            id: sharded.id + 1,
            name: 'Lint and types',
            html_url: `https://github.com/demo/nucleate.app/actions/runs/${sharded.id}/job/${sharded.id + 1}`,
            steps: [{ name: 'Lint', status: 'completed', conclusion: 'success' }],
          },
          log: '',
        },
        // Shard 1 stopped before running tests; shard 3 failed with a screenshot and trace.
        { job: shardJob(sharded, 1, 'failure'), log: stoppedBeforeAnyTest },
        { job: shardJob(sharded, 2, 'success'), log: '' },
        { job: shardJob(sharded, 3, 'failure'), log: aTestFailed },
      ],
      artifacts: [shard1Artifact, shard3Artifact],
      openings: {
        [shard1Artifact.id]: { files: onlyTheReport },
        [shard3Artifact.id]: { files: bothFiles },
      },
    };
    const found = await failedRunOnGitHub(gitHubWith({ failed: [recorded] }));
    expect(found.toOpen).toMatchObject({
      run: sharded,
      job: { name: 'Browser tests (3 of 10)' },
      artifact: { name: 'browser-test-results-shard-3' },
      holds: left,
    });
  });

  it('falls back to any non-expired sharded artifact when the failed shard’s own name is absent', async () => {
    const sharded = run(43);
    const otherShardArtifact = artifact(sharded, {
      id: sharded.id + 107,
      name: 'browser-test-results-shard-7',
    });
    const recorded = {
      run: sharded,
      jobs: [{ job: shardJob(sharded, 3, 'failure'), log: aTestFailed }],
      artifacts: [
        artifact(sharded, {
          id: sharded.id + 103,
          name: 'browser-test-results-shard-3',
          expired: true,
        }),
        otherShardArtifact,
      ],
      openings: { [otherShardArtifact.id]: { files: bothFiles } },
    };
    const found = await failedRunOnGitHub(gitHubWith({ failed: [recorded] }));
    expect(found.toOpen?.artifact?.name).toBe('browser-test-results-shard-7');
    expect(found.toOpen?.holds).toEqual(left);
  });

  /** Minimal stored ZIP archive (method 0) so tests need no external zip tool. @param {Record<string, string>} entries */
  function zipOf(entries) {
    /** @type {Buffer[]} */
    const localParts = [];
    /** @type {Buffer[]} */
    const centralParts = [];
    let offset = 0;
    for (const [name, content] of Object.entries(entries)) {
      const nameBuf = Buffer.from(name, 'utf8');
      const dataBuf = Buffer.from(content, 'utf8');
      const sum = crc32(dataBuf) >>> 0;
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt32LE(sum, 14);
      local.writeUInt32LE(dataBuf.length, 18);
      local.writeUInt32LE(dataBuf.length, 22);
      local.writeUInt16LE(nameBuf.length, 26);
      localParts.push(local, nameBuf, dataBuf);

      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50, 0);
      central.writeUInt16LE(20, 4);
      central.writeUInt16LE(20, 6);
      central.writeUInt32LE(sum, 16);
      central.writeUInt32LE(dataBuf.length, 20);
      central.writeUInt32LE(dataBuf.length, 24);
      central.writeUInt16LE(nameBuf.length, 28);
      central.writeUInt32LE(offset, 42);
      centralParts.push(central, nameBuf);

      offset += local.length + nameBuf.length + dataBuf.length;
    }
    const centralSize = centralParts.reduce((total, part) => total + part.length, 0);
    const count = Object.keys(entries).length;
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(count, 8);
    end.writeUInt16LE(count, 10);
    end.writeUInt32LE(centralSize, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...localParts, ...centralParts, end]);
  }

  it('finds an opening report in a later sharded passed run and downloads the fallback log archive only once per run', async () => {
    const shardedFailed = run(44);
    const failedArtifact = artifact(shardedFailed, {
      id: shardedFailed.id + 103,
      name: 'browser-test-results-shard-3',
    });
    const passedRun = { ...run(45, 'success'), run_attempt: 1 };
    const report = reportOfOpening({ run: shardedFailed, artifact: failedArtifact, holds: left });

    const lintJob = {
      id: passedRun.id + 1,
      name: 'Lint and types',
      html_url: `https://github.com/demo/nucleate.app/actions/runs/${passedRun.id}/job/${passedRun.id + 1}`,
      steps: [{ name: 'Lint', status: 'completed', conclusion: 'success' }],
    };
    const shards = Array.from({ length: 10 }, (_, index) =>
      shardJob(passedRun, index + 1, 'success'),
    );
    const allJobs = [lintJob, ...shards];

    /** @type {Record<string, string>} */
    const archiveEntries = { '0_Lint and types.txt': log('lint ok') };
    for (let i = 1; i <= 10; i++) {
      archiveEntries[`${i}_Browser tests (${i} of 10).txt`] =
        i === 7
          ? log(`  ✓  1 [verify] › e2e/na-16.spec.ts › AC2\n${report}\n  150 passed`)
          : log('  150 passed');
    }
    const archiveBytes = zipOf(archiveEntries);

    let archiveDownloads = 0;
    /** @type {string[]} */
    const requestedJobLogs = [];
    const base = gitHubWith({
      failed: [
        {
          run: shardedFailed,
          jobs: [{ job: shardJob(shardedFailed, 3, 'failure'), log: aTestFailed }],
          artifacts: [failedArtifact],
          opening: { storeNotReached: store },
        },
      ],
      passed: [
        {
          run: passedRun,
          jobs: allJobs.map((j) => ({ job: j, log: '' })),
        },
      ],
    });

    /** @type {Read} */
    const read = async (path, options) => {
      if (path === `/actions/runs/${passedRun.id}/attempts/1/logs` && options?.saveTo) {
        archiveDownloads += 1;
        await writeFile(options.saveTo, archiveBytes);
        return { status: 200, body: undefined };
      }
      if (/^\/actions\/jobs\/\d+\/logs$/.test(path)) {
        const id = Number(path.split('/')[3]);
        if (allJobs.some((j) => j.id === id)) {
          requestedJobLogs.push(path);
          throw new GitHubNotReached('Direct job log store blocked');
        }
      }
      return base.read(path, options);
    };

    const found = await failedRunOnGitHub({ read, open: base.open });
    expect(found.toOpen?.reported).toMatchObject({
      run: passedRun,
      job: { name: 'Browser tests (7 of 10)' },
      holds: left,
    });
    // Non-browser job (`Lint and types`) was skipped; archive downloaded once and reused for shards 1..7.
    expect(requestedJobLogs).toEqual([`/actions/jobs/${shards[0]?.id}/logs`]);
    expect(archiveDownloads).toBe(1);
  });
});
