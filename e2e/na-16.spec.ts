import { execFile, spawnSync } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { expect, type Page } from '@playwright/test';
import * as runs from '../scripts/lib/checks-runs.mjs';
import { everyCheckRan, resultOf } from '../scripts/lib/checks-runs.mjs';
import type { Artifact, Read, Run, Step } from '../scripts/lib/checks-runs.mjs';
import {
  artifactName,
  browserTests,
  checks,
  keptOf,
  runOfTheChecks,
  workflowFile,
} from '../scripts/lib/checks-workflow.mjs';
import {
  failedRunOnGitHub,
  type FailedRun,
  type Opening,
  readerUntil,
  reportOfOpening,
  verdictOn,
} from '../scripts/lib/failed-run.mjs';
import { FileStoreNotReached, readGitHub, refusal } from '../scripts/lib/github.mjs';
import { exitCodeOf, protectionOf, report, settings } from '../scripts/lib/protection.mjs';
import { caption, hold, openEvidencePage, run, show, showPicture, test } from './support/evidence';
import { inner, runTests } from './support/inner-run';

const exec = promisify(execFile);
const repository = join(import.meta.dirname, '..');

// These tests read what GitHub holds: the runs of the workflow with their jobs, logs and
// artifacts, and the rules for `main`. A test that cannot read what it needs fails and says what it
// could not read. On GitHub's machine they are part of a run of the workflow they are about, the
// check every pull request must pass. There a test fails only for what its own commit holds: what
// the run of another pull request left on GitHub is evidence, shown when it is there and never a
// reason to fail (docs/TEST_STRATEGY.md, section 6).
test.describe.configure({ mode: 'parallel', timeout: 120_000 });

/** Asks GitHub for something about this repository, and fails in plain words if it is not given. */
const fromGitHub = <Answer>(what: string, path: string) =>
  runs.given(readGitHub, what, path) as Promise<Answer>;

/**
 * Says what a test read from GitHub, or could not, where it is not missed: in the run's own output,
 * which on GitHub is the log of the browser tests, and in the report, beside the test.
 */
function tell(read: string) {
  test.info().annotations.push({ type: 'read from GitHub', description: read });
  console.log(read);
}

/** The newest runs of the workflow that a pull request started. */
const runsOfTheChecks = (filter: string) => runs.runsOfTheChecks(readGitHub, filter);

/** The jobs of a run. */
const jobsOf = (run: Run) => runs.jobsOf(readGitHub, run);

/** The steps of a run, each with the job it is a step of. */
const stepsOf = (run: Run) => runs.stepsOf(readGitHub, run);

/**
 * The run this test is part of, on GitHub's machine: a run of the checks, and of no other workflow
 * that may one day run these tests too.
 */
const thisRun = runOfTheChecks(process.env);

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
  const finished = await runs.aFinishedRun(readGitHub, stdout.trim());
  if (finished) return finished;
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
    expect(everyCheckRan(steps, Boolean(thisRun)), 'Every check ran, and none was skipped').toBe(
      true,
    );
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
 * Fetches an artifact's file from GitHub as `zip` and lists the paths in it. Whatever keeps it from
 * being read is an answer and not a failure: GitHub's refusal, a file that is no zip file, or the
 * store GitHub keeps the file in, which a builder's cloud session may not reach.
 */
const fetchedAs =
  (read: Read, zip: string) =>
  async ({ id }: Artifact): Promise<Opening> => {
    try {
      const saved = await read(`/actions/artifacts/${id}/zip`, { saveTo: zip });
      if (saved.status !== 200) return { refused: refusal('the file of its artifact', saved) };
    } catch (error) {
      if (error instanceof FileStoreNotReached) return { storeNotReached: error.store };
      throw error;
    }
    const files = await unzip('-Z1', zip).catch(() => undefined);
    if (!files) return { refused: 'What GitHub handed over is no zip file that can be read.' };
    return { files: files.toString().split('\n') };
  };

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

  await test.step('The workflow keeps that folder when the browser tests of a run fail', async () => {
    const kept = keptOf(await readFile(join(repository, workflowFile), 'utf8'));
    expect(kept.when, 'When the workflow keeps it').toBe('${{ failure() }}');
    expect(kept.name, 'The name of the artifact it keeps it as').toBe(artifactName);
    // Where every failed test of a run leaves its screenshot and its trace, as this run's do.
    const results = `${relative(repository, testInfo.project.outputDir)}/`;
    const [folder, ...leftOut] = kept.paths;
    expect(folder, 'The folder the workflow keeps').toBe(results);
    const videos = leftOut.map((path) => /^!.*(\.webm|\.mp4)$/.exec(path)?.[1]);
    expect(videos, 'It leaves out videos and nothing else').toEqual(['.webm', '.mp4']);
    const keeps = `${folder}  as “${kept.name}”, for ${kept.days} days\nwithout  ${videos.join(', ')}`;
    await show(page, `${workflowFile} keeps, when a run fails`, keeps);
  });

  // Left in the results folder, the fetched file would be part of this run's own artifact.
  const zip = testInfo.outputPath(`${artifactName}.zip`);
  try {
    const found =
      await test.step('On GitHub, look for a failed run that shows a failed browser test', async () => {
        await expectGitHubToStartTheChecks(page);
        // The search may take this long and no longer: the test has a limit of its own.
        const read = readerUntil(readGitHub, Date.now() + 45_000);
        return failedRunOnGitHub({ read, open: fetchedAs(read, zip) });
      });
    if (found.passedOver.length > 0) {
      await show(page, 'Passed over, not opened', found.passedOver.join('\n'));
    }
    if (found.toOpen) await showFailedRun(page, found.toOpen, zip);

    // Another run's evidence never fails a run of the checks. Outside one, the test fails when
    // it would otherwise pass having shown nothing of an artifact that GitHub keeps.
    await test.step('What that shows of GitHub, and what it does not', async () => {
      const verdict = verdictOn(found, Boolean(thisRun));
      await show(page, 'On GitHub', verdict.said);
      await hold(page); // several sentences: twice the time of a line
      tell(`AC2 on GitHub: ${verdict.said}`);
      if (verdict.fails) throw new Error(verdict.fails);
    });
  } finally {
    await rm(zip, { force: true });
  }
});

/** Shows a failed run as a person opens it: its log, then its artifact, or why that is not opened. */
async function showFailedRun(page: Page, failed: FailedRun, zip: string) {
  const { run, job, counted, named, artifact, holds, gone, notOpened, reported } = failed;
  await test.step('Its log opens at an address of its own, and names the failed test and what it left', async () => {
    await show(page, `Run ${run.run_number} failed. Its log`, withoutAccount(job.html_url));
    await show(page, 'From that log', counted.join('\n'));
    await show(page, 'The log names what the test left', `${named.screenshot}\n${named.trace}`);
  });

  // GitHub's record of the artifact, as far as it gives one: the day it expires may be missing.
  const kept = artifact
    ? `The artifact “${artifact.name}” of run ${run.run_number}, ` +
      `${Math.ceil(artifact.size_in_bytes / 1024)} KB, kept until ${artifact.expires_at?.slice(0, 10) ?? 'a day GitHub does not name'}`
    : `The artifact of run ${run.run_number}`;
  const notHere = `Not opened here: this machine does not reach ${notOpened}, where GitHub keeps the file.`;
  if (artifact && holds) {
    await test.step('Its artifact opens, and holds the screenshot and the trace of the failed test', async () => {
      await show(page, `${kept}, holds`, `${holds.trace}\n${holds.screenshot}`);
      // The picture is another run's. One that cannot be read or drawn is said, and fails nothing.
      const picture = await unzip('-p', zip, holds.screenshot).catch(() => undefined);
      const shown = picture && showPicture(page, 'The screenshot, from the artifact', picture);
      const drawn = await shown?.then(
        () => true,
        () => false,
      );
      if (!drawn) await show(page, 'The screenshot in the artifact', 'It could not be drawn here.');
      // Where a machine that cannot open the artifact reads back that this run did.
      tell(reportOfOpening({ run, artifact, holds }));
    });
  } else if (reported) {
    await test.step('This machine cannot open its artifact. A run of the checks on GitHub did, and said what it holds', async () => {
      await show(page, kept, notHere);
      const there = `Run ${reported.run.run_number} on GitHub opened it, and its log says it holds`;
      await show(page, there, `${reported.holds.trace}\n${reported.holds.screenshot}`);
      await show(page, 'That log', withoutAccount(reported.job.html_url));
    });
  } else {
    await test.step('Its artifact is not opened', async () => {
      await show(page, kept, gone ?? notHere);
    });
  }
}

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
    // What is on was read. Who is excused from it cannot be: only the owner sees that list.
    const unread =
      'Who may bypass these rules. GitHub shows that list only to someone who may change the ruleset.';
    await show(page, 'Not read', unread);
    await caption(page, 'GitHub refuses a push straight to main from everyone not on that list.');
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
    // All four are on today, the check every pull request must pass among them. The third test
    // holds the three rules that refuse a push; this holds the fourth, which is about a merge.
    const off = settings.filter(({ rule }) => !protection.on.includes(rule));
    expect(
      off.map(({ setting, check }) => `${setting}${check ? `: ${check}` : ''}`),
      'Settings of the guide that GitHub does not apply to main',
    ).toEqual([]);
    // Its verdict ends the output above. Its lines for the settings have left the screen by then.
    const lines = output.split('\n').filter((line) => /^ {2}(on |off) {2}/.test(line));
    await show(page, 'Each setting, as it reported it', lines.join('\n'));
  });
});
