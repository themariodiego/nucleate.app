import { execFile, spawnSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { promisify } from 'node:util';
import { expect, type Page } from '@playwright/test';
import { FileStoreNotReached, readGitHub, refusal } from '../scripts/lib/github.mjs';
import { exitCodeOf, protectionOf, report, settings } from '../scripts/lib/protection.mjs';
import { caption, openEvidencePage, run, show, showPicture, test } from './support/evidence';
import { inner, runTests } from './support/inner-run';

const exec = promisify(execFile);
const repository = join(import.meta.dirname, '..');

// These tests read what GitHub holds: the runs of the workflow with their jobs, logs and
// artifacts, and the rules for `main`. A test that cannot read what it needs fails and says what it
// could not read. On GitHub's machine they are part of a run of the workflow they are about.
test.describe.configure({ mode: 'parallel', timeout: 120_000 });

// The parts of GitHub's answers that these tests read.
interface Run {
  id: number;
  run_number: number;
  name: string;
  path: string;
  event: string;
  conclusion: string | null;
  head_branch: string | null;
}
interface Job {
  id: number;
  html_url: string;
  steps?: Step[];
}
interface Step {
  name: string;
  status: string;
  conclusion: string | null;
}
interface Artifact {
  id: number;
  name: string;
  size_in_bytes: number;
  expired: boolean;
  expires_at: string;
}

/** Asks GitHub for something about this repository, and fails in plain words if it is not given. */
async function fromGitHub<Answer>(what: string, path: string): Promise<Answer> {
  const answer = await readGitHub(path);
  if (answer.status !== 200) throw new Error(refusal(what, answer));
  return answer.body as Answer;
}

/**
 * Says what a test read from GitHub, or could not, where it is not missed: in the run's own output,
 * which on GitHub is the log of the browser tests, and in the report, beside the test.
 */
function tell(read: string) {
  test.info().annotations.push({ type: 'read from GitHub', description: read });
  console.log(read);
}

/** The newest runs of the workflow that a pull request started. */
const runsOfTheChecks = async (filter: string) =>
  (
    await fromGitHub<{ workflow_runs: Run[] }>(
      'the runs of the checks',
      `/actions/workflows/checks.yml/runs?event=pull_request&per_page=10&${filter}`,
    )
  ).workflow_runs;

/** The jobs of a run. */
const jobsOf = async ({ id, run_number }: Run) =>
  (await fromGitHub<{ jobs: Job[] }>(`the jobs of run ${run_number}`, `/actions/runs/${id}/jobs`))
    .jobs;

/** The steps of a run, each with the job it is a step of. */
const stepsOf = async (run: Run) =>
  (await jobsOf(run)).flatMap((job) => (job.steps ?? []).map((step) => ({ ...step, job })));

// The checks the first criterion names, by the names of their steps in the workflow.
const browserTests = 'Browser tests';
const checks = [
  ...['Lint', 'Types', 'Unit and worker tests', 'Database', 'Backlog check and budgets'],
  browserTests,
];

/** The run this test is part of, on GitHub's machine. */
const thisRun = process.env.GITHUB_RUN_ID;

/** What a run did with a check: how its step ended, or that it is running, or that it did not run. */
function resultOf(steps: Step[], check: string) {
  const step = steps.find(({ name }) => name === check);
  return step?.conclusion ?? (step?.status === 'in_progress' ? 'running' : 'not run');
}

/**
 * Whether every check ran in a run: each passed or failed, none was skipped. In the run this test
 * is part of, the browser tests cannot have ended: there they are running.
 */
const everyCheckRan = (steps: Step[]) =>
  checks.every((check) => {
    const result = resultOf(steps, check);
    const stillRunning = Boolean(thisRun) && check === browserTests && result === 'running';
    return result === 'success' || result === 'failure' || stillRunning;
  });

/**
 * Fails, and shows why, when GitHub did not start the newest finished run at all, for a reason that
 * lies with the account, such as its billing. A run like that is not a check that failed and not
 * one that passed: nothing was checked, and no test here may pass on it. Its job has no step and
 * no log, and GitHub's reason is a note on the job. On GitHub's machine there is nothing to ask:
 * the run a test is part of has started.
 */
async function expectGitHubToStartTheChecks(page: Page) {
  if (thisRun) return;
  const [newest] = await runsOfTheChecks('status=completed');
  if (newest?.conclusion !== 'failure') return;
  const jobs = await jobsOf(newest);
  if (jobs.some(({ steps = [] }) => steps.length > 0)) return;
  const notes = await Promise.all(
    jobs.map(({ id }) =>
      fromGitHub<{ message: string }[]>('the notes on that job', `/check-runs/${id}/annotations`),
    ),
  );
  const reason = notes.flatMap((ofJob) => ofJob.map(({ message }) => message)).join('\n');
  const said = reason || 'GitHub gave no reason.';
  await show(page, `GitHub did not start run ${newest.run_number}, the newest. It says`, said);
  throw new Error(
    `GitHub did not start run ${newest.run_number} of the checks, the newest, so nothing was ` +
      `checked: no check passed and none failed. GitHub says: “${said}” Only the owner of the ` +
      'account can change that. Run this test again when a run has started.',
  );
}

/**
 * A run that shows the checks at work, with its steps. On GitHub's machine it is the run this test
 * is part of. Anywhere else it is the newest finished run in which every check ran: of this
 * branch's own pull request if it has one, of another pull request if not.
 */
async function aRunOfTheChecks() {
  if (thisRun) {
    const run = await fromGitHub<Run>('the run this test is part of', `/actions/runs/${thisRun}`);
    let steps: Step[] = [];
    // GitHub shows a step as ended a few seconds after it has.
    await expect(async () => {
      steps = await stepsOf(run);
      expect(checks.map((check) => `${check}: ${resultOf(steps, check)}`)).toEqual(
        checks.map((check) => `${check}: ${check === browserTests ? 'running' : 'success'}`),
      );
    }).toPass({ timeout: 60_000 });
    return { run, steps };
  }
  const { stdout } = await exec('git', ['branch', '--show-current'], { cwd: repository });
  const ofThisBranch = ({ head_branch }: Run) => head_branch === stdout.trim();
  const finished = await runsOfTheChecks('status=completed');
  for (const run of [
    ...finished.filter(ofThisBranch),
    ...finished.filter((r) => !ofThisBranch(r)),
  ]) {
    const steps = await stepsOf(run);
    if (everyCheckRan(steps)) return { run, steps };
  }
  throw new Error(
    'GitHub has no finished run of the checks that a pull request started and in which every ' +
      'check ran. Open a pull request, let its checks finish, and run this test again.',
  );
}

test('AC1: when a pull request is opened, the lint, type, unit, database and browser checks and the backlog check run by themselves', async ({
  page,
}) => {
  await openEvidencePage(page, 'The checks of a pull request, read from GitHub');
  const { run, steps } = await test.step(
    thisRun
      ? 'Read from GitHub the run of the checks that this test is part of'
      : 'Read from GitHub the newest finished run of the checks',
    async () => {
      await expectGitHubToStartTheChecks(page);
      return aRunOfTheChecks();
    },
  );

  await test.step('A pull request started the run. Nobody pressed anything', async () => {
    expect(run.event, 'What started the run').toBe('pull_request');
    expect(run.path, 'The workflow that ran').toBe('.github/workflows/checks.yml');
    await show(
      page,
      `Run ${run.run_number} of “${run.name}”`,
      `started by  ${run.event}\nfor branch  ${run.head_branch ?? 'of a fork'}`,
    );
  });

  await test.step('Lint, types, unit and worker tests, the database, the backlog and the browser tests each ran in it', async () => {
    expect(everyCheckRan(steps), 'Every check ran, and none was skipped').toBe(true);
    const results = checks.map((check) => `${resultOf(steps, check).padEnd(9)}${check}`);
    await show(page, 'Its checks, in the order they ran', results.join('\n'));
    const which = thisRun ? 'the run this test is part of' : 'a finished run in which each ran';
    tell(
      `AC1 read on GitHub run ${run.run_number} of the checks, ${which}: ` +
        `${checks.map((check) => `${check} ${resultOf(steps, check)}`).join(', ')}.`,
    );
  });
});

// The test under this one is run by the one after it, which reads what it leaves behind.
const failsOnPurpose = 'A browser test that fails on purpose';
test(failsOnPurpose, inner, async ({ page }) => {
  await page.goto('/');
  const heading = page.getByRole('heading', { name: 'A heading that no screen has' });
  await expect(heading, 'This test fails on purpose').toBeVisible({ timeout: 1000 });
});

/**
 * The newest of these failed runs in which the browser tests failed and whose artifact GitHub
 * still keeps, with the job they failed in. Nothing, when none of them is one. A run that was
 * started again counts as its last attempt: the jobs GitHub lists for a run are that one's.
 */
async function newestFailedBrowserTests(failedRuns: Run[]) {
  for (const run of failedRuns) {
    const failed = (await stepsOf(run)).find(
      ({ name, conclusion }) => name === browserTests && conclusion === 'failure',
    );
    if (!failed) continue;
    const what = `the artifacts of run ${run.run_number}`;
    const path = `/actions/runs/${run.id}/artifacts`;
    const { artifacts } = await fromGitHub<{ artifacts: Artifact[] }>(what, path);
    const artifact = artifacts.find(
      ({ name, expired }) => name === 'browser-test-results' && !expired,
    );
    if (artifact) return { run, job: failed.job, artifact };
  }
  return undefined;
}

/** Runs `unzip`, which reads the file GitHub hands an artifact over as. */
const unzip = async (...args: string[]) =>
  (
    await exec('unzip', args, { encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 }).catch(
      (error: unknown) => {
        throw new Error('An artifact is read with the `unzip` command, and that did not work.', {
          cause: error,
        });
      },
    )
  ).stdout;

/**
 * The trace of a failed test and the screenshot beside it, among paths: the lines of a log, the
 * files of an artifact. The folder of a failed test lies at the top of the results folder. Deeper
 * lie the runs that tests started themselves, one of which fails on purpose in every run.
 */
function traceAndScreenshot(paths: string[], top = '') {
  const trace =
    paths.find(
      (path) => path.startsWith(top) && /^[^/]+\/trace\.zip$/.test(path.slice(top.length)),
    ) ?? '';
  const beside = `${dirname(trace)}/test-failed-`;
  const screenshot = paths.find((path) => path.startsWith(beside) && path.endsWith('.png')) ?? '';
  return { trace, screenshot };
}

/** How the second test says, in a run's output, that it opened the artifact of a failed run. */
const openedSays = ({ run_number }: Run) =>
  `AC2 opened on GitHub the log of run ${run_number} and its artifact, which holds `;

/**
 * The newest passed run on GitHub in which the second test opened the artifact of this failed run,
 * with what its log says the artifact holds. Nothing, when none of the last three has yet.
 */
async function openedInARun(failedRun: Run) {
  const says = openedSays(failedRun);
  for (const run of (await runsOfTheChecks('status=success')).slice(0, 3)) {
    for (const job of await jobsOf(run)) {
      const what = `the log of run ${run.run_number}`;
      const log = await fromGitHub<string>(what, `/actions/jobs/${job.id}/logs`);
      const [, holds] = log.split(says, 2);
      if (holds) return { run, job, holds: holds.split('\n', 1)[0]?.trim() ?? '' };
    }
  }
  return undefined;
}

/** An address on GitHub without the name of the account, which no video shows. */
const withoutAccount = (address: string) =>
  address.replace(/github\.com\/[^/]+\//, 'github.com/…/');

test('AC2: when a check fails its log can be opened, and for a browser test the screenshot and the trace', async ({
  page,
}, testInfo) => {
  await openEvidencePage(page, 'A browser test that failed: its log, its screenshot, its trace');

  await test.step('On this machine, a browser test that fails leaves a screenshot and a trace in the results folder', async () => {
    const output = testInfo.outputPath('failed');
    const which = ['e2e/na-16.spec.ts', '--grep', failsOnPurpose];
    const [failed] = await runTests(page, 'e2e', output, which, 1);
    expect(failed).toMatchObject({ title: failsOnPurpose, status: 'failed' });
    const left = (name: string) =>
      failed?.attachments.find((attachment) => attachment.name === name)?.path ?? '';
    expect(relative(output, left('trace')), 'The trace').toMatch(/^[^.].*\/trace\.zip$/);
    expect((await unzip('-Z1', left('trace'))).toString(), 'What the trace holds').toContain(
      'test.trace',
    );
    await showPicture(
      page,
      `The screenshot it left, ${relative(output, left('screenshot'))}`,
      await readFile(left('screenshot')),
    );
    await show(page, 'And its trace', relative(output, left('trace')));
  });

  const onGitHub =
    await test.step('On GitHub, find the newest run in which a browser test failed', async () => {
      await expectGitHubToStartTheChecks(page);
      const failedRuns = await runsOfTheChecks('status=failure');
      const found = await newestFailedBrowserTests(failedRuns);
      if (!found) {
        // Not a fault, and not hidden: a failed run's artifact is kept for seven days, and a
        // suite that stays green leaves none. The step before this one is the proof that holds.
        // What is said is what was read: these runs, each as its last attempt.
        const nothing =
          `Read: the ${failedRuns.length} newest failed runs of the checks. In none did a browser ` +
          'test fail in the last attempt and leave an artifact that GitHub still keeps. It keeps ' +
          'one for seven days. So there is no failed run to open today.';
        tell(`AC2 found no failed run to open on GitHub. ${nothing}`);
        await show(page, 'Nothing to open on GitHub today', nothing);
      }
      return found;
    });
  if (!onGitHub) return;
  const { run: failedRun, job, artifact } = onGitHub;

  await test.step('Its log opens at an address of its own, and names the failed test and what it left', async () => {
    const log = await fromGitHub<string>(
      'the log of the failed job',
      `/actions/jobs/${job.id}/logs`,
    );
    // Each line of a log starts with the moment it was written.
    const lines = log.split('\n').map((line) => line.replace(/^\S+Z /, '').trimEnd());
    const counted = lines.findIndex((line) => /^\s*\d+ failed$/.test(line));
    expect(counted, 'The line of the log that counts the failed tests').toBeGreaterThan(-1);
    expect(job.html_url).toMatch(/\/actions\/runs\/\d+\/job\/\d+$/);
    const left = traceAndScreenshot(
      lines.map((line) => line.trim()),
      'test-results/',
    );
    expect(left.trace, 'The trace of a failed test, named in the log').not.toBe('');
    expect(left.screenshot, 'The screenshot of the same test, named in the log').not.toBe('');
    await show(page, `Run ${failedRun.run_number} failed. Its log`, withoutAccount(job.html_url));
    await show(page, 'From that log', lines.slice(counted, counted + 2).join('\n'));
    await show(page, 'The log names what the test left', `${left.screenshot}\n${left.trace}`);
  });

  await test.step('Open its artifact, for the screenshot and the trace of the failed test', async () => {
    const run = `run ${failedRun.run_number}`;
    const size = `${Math.ceil(artifact.size_in_bytes / 1024)} KB`;
    const kept = `The artifact “${artifact.name}” of ${run}, ${size}, kept until ${artifact.expires_at.slice(0, 10)}`;
    const zip = testInfo.outputPath(`${artifact.name}.zip`);
    try {
      const saved = await readGitHub(`/actions/artifacts/${artifact.id}/zip`, { saveTo: zip });
      if (saved.status !== 200) throw new Error(refusal('the artifact of the failed run', saved));
      const { trace, screenshot } = traceAndScreenshot(
        (await unzip('-Z1', zip)).toString().split('\n'),
      );
      expect(trace, 'The trace of a failed test, in the artifact').not.toBe('');
      expect(screenshot, 'The screenshot of the same test, in the artifact').not.toBe('');
      await show(page, `${kept}, holds`, `${trace}\n${screenshot}`);
      await showPicture(
        page,
        'The screenshot, from the artifact',
        await unzip('-p', zip, screenshot),
      );
      tell(`${openedSays(failedRun)}${trace} and ${screenshot}`);
    } catch (error) {
      // A builder's cloud session may reach GitHub and not the store GitHub keeps the file in. That
      // is no fault of the checks, and it is said where it is not missed. On GitHub's machine, in
      // every run of the workflow, nothing excuses it: there the file is opened or the test fails.
      if (thisRun || !(error instanceof FileStoreNotReached)) throw error;
      const notOpened = `this machine’s network does not reach ${error.store}, where GitHub keeps the file`;
      await show(page, kept, `Not opened here: ${notOpened}.`);
      // What this machine cannot open, a run of the workflow has opened or will: read what it said.
      const elsewhere = await openedInARun(failedRun);
      const there = elsewhere
        ? `Run ${elsewhere.run.run_number} on GitHub opened it, and its log says it holds`
        : 'No run on GitHub has opened it yet. The next run of the checks does';
      await show(page, there, elsewhere?.holds.replace(' and ', '\n') ?? 'Nothing to show today.');
      if (elsewhere) await show(page, 'That log', withoutAccount(elsewhere.job.html_url));
      tell(
        `AC2 opened on GitHub the log of ${run}. It did not open its artifact: ${notOpened}. ` +
          `${there}${elsewhere ? ` ${elsewhere.holds}` : ''}.`,
      );
    } finally {
      // Left in the results folder, the file would be part of this run's own artifact.
      await rm(zip, { force: true });
    }
  });
});

/** What the hook of a build session answers when Claude is about to run a shell command. */
function hookAnswers(command: string): string {
  // The folder is one that is no checkout, so the answer does not depend on the branch this
  // checkout is on: the hook also refuses any push at all from `main`.
  const asked = JSON.stringify({ tool_input: { command }, cwd: tmpdir() });
  const { stdout } = spawnSync('node', ['.claude/hooks/guard-bash.mjs'], {
    cwd: repository,
    input: asked,
    encoding: 'utf8',
  });
  if (!stdout) return 'allowed';
  const { hookSpecificOutput: answer } = JSON.parse(stdout) as {
    hookSpecificOutput: { permissionDecision: string; permissionDecisionReason: string };
  };
  return `${answer.permissionDecision}: ${answer.permissionDecisionReason}`;
}

// The rules that each refuse one way of changing main with a push: a new commit, a commit put in
// the place of another, and the branch taken away.
const refusesAPush = ['pull_request', 'non_fast_forward', 'deletion'];

test('AC3: a change pushed straight to main is refused, by GitHub’s rules and by the hook of a build session', async ({
  page,
}) => {
  await openEvidencePage(page, 'A push straight to main');

  const protection = await test.step('Ask GitHub which rules apply to main', async () => {
    const answer = await readGitHub('/rules/branches/main');
    const read = protectionOf(answer);
    expect(read.state, read.why).not.toBe('unknown');
    // GitHub lists a rule here only while its ruleset is active.
    const rules = read.on.length > 0 ? read.on.join('\n') : 'No rule applies to main.';
    const answers = read.why ? `${answer.status}: ${read.why}` : rules;
    await show(page, 'GitHub answers with the rules that apply', answers);
    return read;
  });

  await test.step('GitHub refuses it: a commit without a pull request, a force push and a deletion', async () => {
    const rules = settings.filter(({ rule }) => refusesAPush.includes(rule));
    const off = rules.filter(({ rule }) => !protection.on.includes(rule));
    expect(
      off.map(({ setting }) => setting),
      `GitHub does not refuse every push straight to main: these settings are off. ` +
        `${protection.why}\nREADME.md, “Protect main”, lists the steps.`,
    ).toEqual([]);
    const applying = rules.map(({ setting }) => setting).join('\n');
    await show(page, 'So on main these settings are switched on', applying);
    await caption(page, 'Main takes a change only through a pull request.');
  });

  await test.step('In a build session the hook refuses a push to main, and lets a story branch through', async () => {
    const answers = ['git push origin main', 'git push origin HEAD:main'].map(hookAnswers);
    for (const answer of answers) {
      expect(answer).toMatch(/^deny: .*pushing to a protected branch/);
    }
    const story = hookAnswers('git push -u origin story/na-16');
    expect(story).toBe('allowed');
    await show(page, 'The hook, asked about `git push origin main`', answers[0] ?? '');
    await show(page, 'Asked about `git push -u origin story/na-16`', story);
  });
});

test('AC4: the repository guide lists the protection settings for main, and a script reports whether they are switched on', async ({
  page,
}) => {
  await openEvidencePage(page, 'The protection settings for main');

  await test.step('The repository guide, README.md, lists the settings under “Protect main”', async () => {
    const guide = await readFile(join(repository, 'README.md'), 'utf8');
    const [, section = ''] = /^## Protect `main`\n(.*?)(?=^## )/ms.exec(guide) ?? [];
    for (const { setting, check } of settings) {
      expect(section, 'The section “Protect main” of README.md').toContain(setting);
      if (check) expect(section, `The check that “${setting}” names`).toContain(`\`${check}\``);
    }
    // Each point of the list up to its first full stop, without the marks of its formatting: the
    // whole list is longer than a screen of the video.
    const listed = section
      .split('\n')
      .filter((line) => line.startsWith('- '))
      .map((line) => line.replace(/[*`]/g, '').replace(/\. .*$/, ''));
    await show(page, 'README.md, “Protect main”, lists', listed.join('\n'));
  });

  await test.step('pnpm protection asks GitHub and reports each setting as on or off', async () => {
    const { exitCode, output } = await run(page, ['pnpm', 'protection']);
    for (const { setting } of settings) {
      expect(output).toMatch(new RegExp(`^  (on |off)  ${setting}`, 'm'));
    }
    // What it reports is what GitHub holds, read here a second time.
    const protection = protectionOf(await readGitHub('/rules/branches/main'));
    expect(protection.state, protection.why).not.toBe('unknown');
    expect(output).toContain(report('main', protection));
    expect(exitCode, 'Exit code: 0 when all is on, 1 when not').toBe(exitCodeOf(protection));
    // Its verdict ends the output above. Its lines for the settings have left the screen by then.
    const lines = output.split('\n').filter((line) => /^ {2}(on |off) {2}/.test(line));
    await show(page, 'Each setting, as it reported it', lines.join('\n'));
  });
});
