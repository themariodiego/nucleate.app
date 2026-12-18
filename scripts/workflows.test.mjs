import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '../package.json' with { type: 'json' };
import {
  browserShards,
  browserTests,
  checks,
  keptOf,
  runOfTheChecks,
  shardArtifactName,
  stepsIn,
  workflowFile,
} from './lib/checks-workflow.mjs';
import { requiredCheck } from './lib/protection.mjs';
import { preview as previewAddress, production as productionAddress } from './lib/published.mjs';
import {
  acceptanceWorkflow,
  commandOf,
  jobsIn,
  previewWorkflow,
  productionWorkflow,
  saidIn,
  workflowFiles,
} from './lib/workflow-files.mjs';

// What must stay true of the workflows whatever else changes in them. They are the things in this
// repository that run with a token of GitHub's on a machine nobody watches: the checks every pull
// request into `main` must pass, the deploy of the preview, which holds the one secret, and the
// two steps that change the board in a person's name. The files are read as text. Whether GitHub
// runs them is asked of GitHub itself, in e2e/na-16.spec.ts and e2e/na-17.spec.ts.
const files = workflowFiles().map(({ name, text }) => ({
  name,
  text,
  // Without its comments, which may name what the workflow itself must not do.
  said: saidIn(text),
  jobs: jobsIn(text),
}));
/** @param {string} name */
const fileNamed = (name) => {
  const file = files.find((one) => one.name === name);
  if (!file) throw new Error(`.github/workflows/ has no ${name}.`);
  return file;
};
/** Every job of every workflow, named as `preview.yml deploy`. */
const jobs = files.flatMap(({ name, jobs: ofFile }) =>
  ofFile.map((job) => ({ ...job, named: `${name} ${job.id}` })),
);
/** @param {string} file @param {string} id */
const jobNamed = (file, id) => {
  const job = jobs.find(({ named }) => named === `${file} ${id}`);
  if (!job) throw new Error(`${file} has no job ${id}.`);
  return job;
};
/** @param {string} text @param {string} key the lines under a key at the left edge, such as `on` */
const under = (text, key) => new RegExp(`^${key}:\\n((?: .*\\n)+)`, 'm').exec(text)?.[1];

describe('every workflow', () => {
  it('is one of the four that these tests hold: a new one is added here with it', () => {
    expect(files.map(({ name }) => name)).toEqual([
      'acceptance.yml',
      'checks.yml',
      'deploy-production.yml',
      'preview.yml',
    ]);
    for (const { name, jobs: ofFile } of files) {
      expect(ofFile.length, `The jobs of ${name}`).toBeGreaterThan(0);
      for (const { steps, id } of ofFile) {
        expect(steps.length, `The steps of ${name} ${id}`).toBeGreaterThan(0);
      }
    }
  });

  it('pins every action to a commit, with its version beside it', () => {
    for (const { name, said } of files) {
      const used = said.match(/uses: .*/g) ?? [];
      expect(used.length, `The actions of ${name}`).toBeGreaterThan(0);
      for (const action of used) {
        expect(action, name).toMatch(/^uses: [\w-]+\/[\w-]+@[0-9a-f]{40} # v\d+\.\d+\.\d+$/);
      }
    }
    expect(fileNamed('checks.yml').said.match(/uses: .*/g)?.length).toBeGreaterThan(3);
  });

  it('never hands its rights to code from a fork', () => {
    for (const { name, said } of files) {
      expect(said, name).not.toMatch(/pull_request_target|workflow_run/);
    }
  });

  it('lets no step fail and be passed over', () => {
    for (const { name, said } of files) expect(said, name).not.toContain('continue-on-error');
  });

  it('puts nothing that an event carries inside a command: it reaches a step through `env`', () => {
    // A branch's name or a comment is whatever somebody typed. Inside a command it would be run.
    const commands = jobs.flatMap(({ named, steps }) =>
      steps.map((step) => ({ named, command: commandOf(step) })),
    );
    expect(commands.filter(({ command }) => command).length).toBeGreaterThan(15);
    for (const { named, command } of commands) expect(command, named).not.toContain('${{');
  });

  it('gives its token the right to read, and names each job that may do more', () => {
    for (const { name, said } of files) {
      const rights = (under(said, 'permissions') ?? '').trimEnd().split('\n');
      for (const right of rights) expect(right, name).toMatch(/^ {2}[\w-]+: read$/);
    }
    const ofTheirOwn = jobs.flatMap(({ named, head }) => {
      const [, inline, listed = ''] = /^permissions:(?: (.*)|\n((?: {2}.*\n?)+))/m.exec(head) ?? [];
      const rights = inline ?? listed.trim().split(/\n\s*/).join(', ');
      return rights ? [`${named}: ${rights}`] : [];
    });
    expect(ofTheirOwn).toEqual([
      // The two that write the board's change to a branch for a person, and say on the pull
      // request where it is. The rehearsal writes nowhere.
      'acceptance.yml accept: contents: write, pull-requests: write',
      'acceptance.yml send-back: contents: write, pull-requests: write',
      // The job that refuses production deploys from branches other than main has no rights at all.
      'deploy-production.yml not-main: {}',
      // The job that only says a branch is no epic branch has no rights at all.
      'preview.yml not-an-epic-branch: {}',
    ]);
  });

  it('reads repository secrets in the deploy jobs only, each inside its own GitHub environment', () => {
    const reading = jobs.filter(({ head, steps }) => /\bsecrets\b/.test([head, ...steps].join()));
    expect(reading.map(({ named }) => named)).toEqual([
      'deploy-production.yml deploy',
      'preview.yml deploy',
    ]);
    expect(reading[0]?.head).toMatch(/^environment:\n {2}name: production$/m);
    expect(reading[1]?.head).toMatch(/^environment:\n {2}name: preview$/m);
    // Nothing above the jobs reads one either.
    for (const { name, said } of files) {
      expect(said.split(/^jobs:$/m)[0], name).not.toMatch(/\bsecrets\b/);
    }
  });

  it('ends every job after minutes, not hours, on the system a builder’s session has', () => {
    // A browser shard runs a tenth of the browser suite one case at a time.
    const mostMinutes = (/** @type {string} */ named) => (named === 'checks.yml browser' ? 25 : 20);
    for (const { named, head } of jobs) {
      expect(head, named).toMatch(/^runs-on: ubuntu-24\.04$/m);
      const [, minutes] = /^timeout-minutes: (\d+)$/m.exec(head) ?? [];
      expect(Number(minutes), `The minutes ${named} may take`).toBeGreaterThan(0);
      expect(Number(minutes), `The minutes ${named} may take`).toBeLessThanOrEqual(
        mostMinutes(named),
      );
    }
  });
});

describe('the checks (checks.yml)', () => {
  // It is the one workflow whose check every pull request into `main` must pass.
  const workflow = fileNamed('checks.yml').text;
  const { said } = fileNamed('checks.yml');
  const steps = stepsIn(workflow);

  it('is the file the tests that read its runs back look for', () => {
    expect(workflowFile).toBe('.github/workflows/checks.yml');
  });

  it('is started by a pull request and by nothing else', () => {
    expect(under(said, 'on')).toBe('  pull_request:\n');
  });

  it('gives its token the right to read, and no other', () => {
    expect(under(said, 'permissions')).toBe('  contents: read\n  actions: read\n');
    expect(said.match(/permissions:/g), 'No job asks for rights of its own').toHaveLength(1);
  });

  it('uses no secret of the repository: the only token is the run’s own', () => {
    expect(said).not.toMatch(/\bsecrets\b/);
    const expressions = said.match(/\$\{\{.*?\}\}/g) ?? [];
    expect(expressions.filter((expression) => /token/i.test(expression))).toEqual([
      '${{ github.token }}',
    ]);
  });

  it('ends an older run of the same pull request, and no run goes on for hours', () => {
    expect(said).toMatch(
      /^concurrency:\n {2}group: .*github\.ref.*\n {2}cancel-in-progress: true$/m,
    );
    expect(said).toMatch(/^ {4}timeout-minutes: \d+$/m);
  });

  const checkJobs = fileNamed('checks.yml').jobs;
  const stage1 = ['lint-and-types', 'unit-and-worker', 'database-and-budgets'];
  const browserJob = jobNamed('checks.yml', 'browser');
  const checksJob = jobNamed('checks.yml', 'checks');

  it('runs three fast jobs in parallel, ten browser shards after them, and reports under the name the ruleset for main requires', () => {
    expect(checkJobs.map(({ id }) => id)).toEqual([...stage1, 'browser', 'checks']);
    for (const id of stage1) {
      const job = jobNamed('checks.yml', id);
      expect(job.head, job.named).not.toMatch(/^needs:/m);
      expect(job.head, job.named).not.toMatch(/^if:/m);
    }
    const checkouts = steps.filter((step) => step.startsWith('uses: actions/checkout@'));
    expect(checkouts).toHaveLength(4);
    for (const checkout of checkouts) {
      expect(checkout).toMatch(/\nwith:\n {2}persist-credentials: false$/);
    }
    // Stage 2 waits for all Stage 1 jobs so NA-16 AC1 sees every fast check passed, and shards 10 ways.
    const shards = Array.from({ length: browserShards }, (_, index) => index + 1).join(', ');
    expect(browserJob.head).toMatch(
      new RegExp(
        String.raw`^name: Browser tests \(\$\{\{ matrix\.shard \}\} of ${browserShards}\)$`,
        'm',
      ),
    );
    expect(browserJob.head).toMatch(
      /^needs: \[lint-and-types, unit-and-worker, database-and-budgets\]$/m,
    );
    expect(browserJob.head).toMatch(
      new RegExp(
        String.raw`^strategy:\n {2}fail-fast: false\n {2}matrix:\n {4}shard: \[${shards}\]$`,
        'm',
      ),
    );
    expect(browserJob.head).not.toMatch(/^if:/m);
    // A pull request into main waits for a check of this name. Under another, it waits for ever.
    expect(/^name: (.*)$/m.exec(checksJob.head)?.[1]).toBe(requiredCheck);
    expect(checksJob.head).toMatch(
      /^needs: \[lint-and-types, unit-and-worker, database-and-budgets, browser\]$/m,
    );
    expect(checksJob.head).toMatch(/^if: always\(\)$/m);
    const [gateStep = ''] = checksJob.steps;
    expect(checksJob.steps).toHaveLength(1);
    for (const upstream of [...stage1, 'browser']) {
      expect(gateStep).toContain(`\${{ needs.${upstream}.result }}`);
    }
    expect(commandOf(gateStep)).toContain('!= "success"');
  });

  // The command each check's step runs. A step is read whole, so that one that carries anything
  // more, such as a condition or `continue-on-error`, is not the step that is expected here.
  const commands = new Map([
    ['Lint', 'pnpm lint'],
    ['Types', 'pnpm typecheck'],
    ['Unit and worker tests', 'pnpm test'],
    ['Database', 'pnpm db:check'],
    [
      'Backlog check and budgets',
      'pnpm check:backlog && pnpm check:isolation && pnpm check:budgets',
    ],
    [
      browserTests,
      `pnpm e2e --shard="$SHARD/${browserShards}"\nenv:\n  GITHUB_TOKEN: \${{ github.token }}\n  SHARD: \${{ matrix.shard }}`,
    ],
  ]);

  describe('the six checks', () => {
    it('each run under their own name, in order, the command of the factory loop and nothing more', () => {
      expect([...commands.keys()]).toEqual(checks);
      const theirs = steps.filter((step) =>
        checks.some((check) => step.startsWith(`name: ${check}\n`)),
      );
      expect(theirs).toEqual(checks.map((check) => `name: ${check}\nrun: ${commands.get(check)}`));
    });

    it('cannot fail and be passed over: nothing goes on after an error, and no check has a condition', () => {
      expect(said).not.toContain('continue-on-error');
      const conditional = steps.filter((step) => /^\s*if:/m.test(step));
      expect(conditional.map((step) => step.split('\n', 1)[0])).toEqual([
        'name: Keep what the failed browser tests left',
      ]);
      // Only the failure-artifact upload step and the `checks` aggregator (`if: always()`).
      expect(said.match(/^\s*if:/gm)).toHaveLength(2);
      for (const command of commands.values()) expect(command).not.toMatch(/\|\||;|set \+e/);
    });

    it('are, with the database check, every part of `pnpm check`, each run once', () => {
      const ran = ['Database', 'Backlog check and budgets'].flatMap(
        (check) => commands.get(check)?.split(' && ') ?? [],
      );
      expect(ran.sort()).toEqual(manifest.scripts.check.split(' && ').sort());
    });
  });

  it('keeps what the browser tests left when a run fails, without the videos, for a week', () => {
    // The name is the one story 1.4's test looks for on GitHub, and a person on the run's page.
    expect(keptOf(workflow)).toEqual({
      when: '${{ failure() }}',
      name: shardArtifactName,
      paths: ['test-results/', '!test-results/**/*.webm', '!test-results/**/*.mp4'],
      days: 7,
    });
    // It is the step after the browser tests, the last of the browser job, and GitHub's own action.
    expect(browserJob.steps.at(-2)).toMatch(new RegExp(`^name: ${browserTests}\n`));
    expect(browserJob.steps.at(-1)).toMatch(
      /^name: Keep what the failed browser tests left\nif: \$\{\{ failure\(\) \}\}\nuses: actions\/upload-artifact@[0-9a-f]{40} # v\d+\.\d+\.\d+\nwith:\n/,
    );
  });

  describe('a process that asks whether it is part of a run of this workflow', () => {
    const inARun = { GITHUB_RUN_ID: '44751010057' };
    const ofThisWorkflow = `demo/nucleate.app/${workflowFile}@refs/pull/2/merge`;

    it('is given the run’s number in a run of the checks', () => {
      expect(runOfTheChecks({ ...inARun, GITHUB_WORKFLOW_REF: ofThisWorkflow })).toBe(
        '44751010057',
      );
    });

    it('is given nothing in a run of another workflow, which GitHub gives a number too', () => {
      const ofAnother = 'demo/nucleate.app/.github/workflows/acceptance.yml@refs/heads/main';
      expect(runOfTheChecks({ ...inARun, GITHUB_WORKFLOW_REF: ofAnother })).toBeUndefined();
      expect(runOfTheChecks(inARun)).toBeUndefined();
    });

    it('is given nothing on a builder’s machine', () => {
      expect(runOfTheChecks({})).toBeUndefined();
    });
  });
});

describe('the deploy of the preview (preview.yml)', () => {
  // It holds the one secret the repository has, a Cloudflare token.
  const { said } = fileNamed(previewWorkflow.file);
  const deploy = jobNamed(previewWorkflow.file, 'deploy');
  const refusal = jobNamed(previewWorkflow.file, 'not-an-epic-branch');

  it('is started by a push to an epic branch or by hand, and by nothing else', () => {
    expect(under(said, 'on')).toBe("  push:\n    branches: ['epic/**']\n  workflow_dispatch:\n");
  });

  it('gives GitHub’s own token the right to read the code, and runs one deploy at a time without ending the one under way', () => {
    expect(under(said, 'permissions')).toBe('  contents: read\n');
    expect(under(said, 'concurrency')).toBe('  group: preview\n  cancel-in-progress: false\n');
    expect(said).not.toMatch(/: write\b/);
  });

  it('is two jobs: one deploys from an epic branch, the other says in a failed run that a branch is not one', () => {
    expect(fileNamed(previewWorkflow.file).jobs.map(({ id }) => id)).toEqual([
      'deploy',
      'not-an-epic-branch',
    ]);
    expect(deploy.head).toMatch(/^name: Deploy the preview$/m);
    expect(deploy.head).toMatch(/^if: startsWith\(github\.ref, 'refs\/heads\/epic\/'\)$/m);
    expect(refusal.head).toMatch(/^name: Not an epic branch$/m);
    expect(refusal.head).toMatch(
      /^if: \$\{\{ !startsWith\(github\.ref, 'refs\/heads\/epic\/'\) \}\}$/m,
    );
    expect(refusal.steps).toHaveLength(1);
    expect(commandOf(refusal.steps[0] ?? '')).toContain('exit 1');
  });

  it('tells GitHub the preview’s address, as the address of the environment it deploys to', () => {
    // GitHub records it with the deployment (`environment_url`), and names the pull request and
    // the branch a deployment came from. The first criterion of story 1.5 leans on this address
    // being the one the tests and the documents call the preview.
    expect(deploy.head).toMatch(
      new RegExp(`^environment:\\n {2}name: preview\\n {2}url: ${previewAddress}$`, 'm'),
    );
  });

  it('runs, in order, these steps and no other: the lockfile’s install, the build, and the deploy command', () => {
    const named = deploy.steps.map((step) => step.split('\n', 1)[0]?.replace(/@.*/, ''));
    expect(named).toEqual([
      'name: Is the Cloudflare token there?',
      'uses: actions/checkout',
      'uses: pnpm/action-setup',
      'uses: actions/setup-node',
      'name: Install what the lockfile names',
      'name: Build the app for the preview',
      `name: ${previewWorkflow.deployStep}`,
    ]);
    // Read whole, so that a step that carries a condition or anything more is not the step here.
    expect(deploy.steps.slice(-3)).toEqual([
      'name: Install what the lockfile names\nrun: pnpm install --frozen-lockfile',
      'name: Build the app for the preview\nrun: pnpm build:preview',
      `name: ${previewWorkflow.deployStep}\nrun: node scripts/deploy-preview.mjs\nenv:\n  CLOUDFLARE_API_TOKEN: \${{ secrets.CLOUDFLARE_API_TOKEN }}`,
    ]);
    expect(deploy.steps.filter((step) => /^\s*if:/m.test(step))).toEqual([]);
  });

  it('gives the token to nothing that installs or builds: one step gets it, the last, and that step is the deploy command and nothing around it', () => {
    const withTheSecret = deploy.steps.filter((step) => step.includes('secrets.'));
    // One step learns only whether the secret is there. One step gets it: the deploy command.
    expect(withTheSecret).toHaveLength(2);
    expect(withTheSecret[0]).toContain("TOKEN_IS_SET: ${{ secrets.CLOUDFLARE_API_TOKEN != '' }}");
    expect(withTheSecret[0]).not.toContain('CLOUDFLARE_API_TOKEN:');
    expect(withTheSecret[1]).toBe(deploy.steps.at(-1));
    // Neither the job nor the workflow hands it to every step.
    expect(deploy.head).not.toMatch(/^env:/m);
    expect(said.split(/^jobs:$/m)[0]).not.toMatch(/^env:/m);
    // The step that has it starts no package manager, which would run whatever a package asks
    // to be run around a command. It runs the project's own command, which builds nothing.
    expect(commandOf(deploy.steps.at(-1) ?? '')).toBe('node scripts/deploy-preview.mjs');
    expect(manifest.scripts['deploy:preview']).toBe('node scripts/deploy-preview.mjs');
    expect(manifest.scripts['build:preview']).toBe('node scripts/build-preview.mjs');
    const deployCommand = readFileSync(new URL('deploy-preview.mjs', import.meta.url), 'utf8');
    expect(deployCommand).not.toMatch(/\bbuild\(|\bvite\b|pnpm install/);
    // And it is that command which resets the preview and looks through its demo door with the
    // code: what the look does is tried in scripts/lib/door-proof.test.mjs, and this is its call.
    expect(deployCommand).toContain(
      'await resetAndLook({ fetch, say, origin: preview, seedToken, door, onGitHub })',
    );
    expect(said).not.toMatch(/wrangler|curl|api\.cloudflare/);
  });

  it('ends its deploy by resetting and looking through the demo door before saying the preview is there, and never touches production’s address', () => {
    const deployCommand = readFileSync(new URL('deploy-preview.mjs', import.meta.url), 'utf8');
    const inOrder = [
      'refusalToDeployToPreview(config)',
      'await resetAndLook({ fetch, say, origin: preview, seedToken, door, onGitHub })',
      'The preview is at ${preview} with the demo chapters Alpha and Beta.',
    ].map((words) => deployCommand.indexOf(words));
    expect(inOrder).not.toContain(-1);
    expect(inOrder).toEqual(inOrder.toSorted((one, other) => one - other));
    expect(deployCommand).not.toContain('dk.nucleate.app');
  });

  it('reads no cache in the job that holds the secret, and leaves no token of GitHub’s in its checkout', () => {
    const steps = deploy.steps.join('\n');
    expect(steps).not.toMatch(/actions\/cache/);
    expect(steps).toMatch(/^ {2}package-manager-cache: false$/m);
    expect(steps).toMatch(/^ {2}persist-credentials: false$/m);
  });
});

describe('the deploy of production (deploy-production.yml)', () => {
  const { said } = fileNamed(productionWorkflow.file);
  const build = jobNamed(productionWorkflow.file, 'build');
  const deploy = jobNamed(productionWorkflow.file, 'deploy');
  const refusal = jobNamed(productionWorkflow.file, 'not-main');

  it('is started by hand only (workflow_dispatch), never on push or pull request, with only the three non-PII chapter inputs', () => {
    const trigger = under(said, 'on') ?? '';
    expect(trigger).toMatch(/^ {2}workflow_dispatch:\n {4}inputs:\n/);
    expect(trigger).not.toMatch(/^ {2}(push|pull_request|pull_request_target|workflow_run):/m);
    const inputNames = Array.from(trigger.matchAll(/^ {6}([a-z0-9_]+):$/gm), ([, name]) => name);
    expect(inputNames).toEqual(['chapter_name', 'chapter_slug', 'chapter_country']);
    expect(trigger).not.toMatch(/\blead_email\b/);
    for (const input of inputNames) {
      expect(trigger).toMatch(
        new RegExp(
          `^ {6}${input}:\\n {8}description: .+?\\n {8}required: false\\n {8}default: ''\\n {8}type: string$`,
          'm',
        ),
      );
    }
  });

  it('gives GitHub’s own token read-only rights and runs one deploy at a time without interrupting a live deploy', () => {
    expect(under(said, 'permissions')).toBe('  contents: read\n');
    expect(under(said, 'concurrency')).toBe('  group: production\n  cancel-in-progress: false\n');
    expect(said).not.toMatch(/: write\b/);
  });

  it('is three jobs: secret-free build and isolated deploy on main only, plus not-main refusal on any other branch', () => {
    expect(fileNamed(productionWorkflow.file).jobs.map(({ id }) => id)).toEqual([
      'build',
      'deploy',
      'not-main',
    ]);
    expect(build.head).toMatch(/^name: Build production bundle$/m);
    expect(build.head).toMatch(/^if: github\.ref == 'refs\/heads\/main'$/m);
    expect(build.head).not.toMatch(/^environment:/m);
    expect([build.head, ...build.steps].join('\n')).not.toMatch(/\bsecrets\b/);

    expect(deploy.head).toMatch(/^name: Deploy production$/m);
    expect(deploy.head).toMatch(/^needs: \[build\]$/m);
    expect(deploy.head).toMatch(/^if: github\.ref == 'refs\/heads\/main'$/m);

    expect(refusal.head).toMatch(/^name: Not the main branch$/m);
    expect(refusal.head).toMatch(/^if: \$\{\{ github\.ref != 'refs\/heads\/main' \}\}$/m);
    expect(refusal.head).toMatch(/^permissions: \{\}$/m);
    expect(refusal.steps).toHaveLength(1);
    expect(commandOf(refusal.steps[0] ?? '')).toContain('exit 1');
  });

  it('deploys inside GitHub’s production environment at dk.nucleate.app', () => {
    expect(deploy.head).toMatch(
      new RegExp(`^environment:\\n {2}name: production\\n {2}url: ${productionAddress}$`, 'm'),
    );
  });

  it('builds in a secret-free job and uploads only apps/web/dist/ (without .dev.vars) for 1 day', () => {
    const named = build.steps.map((step) => step.split('\n', 1)[0]?.replace(/@.*/, ''));
    expect(named).toEqual([
      'uses: actions/checkout',
      'uses: pnpm/action-setup',
      'uses: actions/setup-node',
      'name: Install what the lockfile names',
      'name: Build the app for production',
      'name: Upload production bundle',
    ]);
    expect(build.steps.slice(-3, -1)).toEqual([
      'name: Install what the lockfile names\nrun: pnpm install --frozen-lockfile',
      'name: Build the app for production\nrun: pnpm build:production',
    ]);
    expect(build.steps.at(-1)).toMatch(
      /^name: Upload production bundle\nuses: actions\/upload-artifact@[0-9a-f]{40} # v\d+\.\d+\.\d+\nwith:\n {2}name: production-bundle\n {2}path: \|\n {4}apps\/web\/dist\/\n {4}!apps\/web\/dist\/\*\*\/\.dev\.vars\n {2}if-no-files-found: error\n {2}retention-days: 1$/,
    );
    expect(build.steps.filter((step) => /^\s*if:/m.test(step))).toEqual([]);
  });

  it('runs deploy in a fresh job installing only @nucleate/worker with --ignore-scripts, downloading the bundle, and running node scripts/deploy-production.mjs', () => {
    const named = deploy.steps.map((step) => step.split('\n', 1)[0]?.replace(/@.*/, ''));
    expect(named).toEqual([
      'name: Are the production secrets there?',
      'uses: actions/checkout',
      'uses: pnpm/action-setup',
      'uses: actions/setup-node',
      'name: Install Wrangler from lockfile without scripts',
      'name: Download production bundle',
      `name: ${productionWorkflow.deployStep}`,
    ]);
    expect(deploy.steps.at(-3)).toBe(
      'name: Install Wrangler from lockfile without scripts\nrun: pnpm install --frozen-lockfile --ignore-scripts --filter @nucleate/worker',
    );
    expect(deploy.steps.at(-2)).toMatch(
      /^name: Download production bundle\nuses: actions\/download-artifact@[0-9a-f]{40} # v\d+\.\d+\.\d+\nwith:\n {2}name: production-bundle\n {2}path: apps\/web\/dist$/,
    );
    expect(deploy.steps.at(-1)).toBe(
      [
        `name: ${productionWorkflow.deployStep}`,
        'run: node scripts/deploy-production.mjs',
        'env:',
        '  CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}',
        '  RESEND_API_KEY: ${{ secrets.RESEND_API_KEY }}',
        '  FIRST_LEAD_EMAIL: ${{ secrets.FIRST_LEAD_EMAIL }}',
        '  MAINTAINER_EMAIL: ${{ vars.MAINTAINER_EMAIL }}',
        '  CHAPTER_NAME: ${{ inputs.chapter_name }}',
        '  CHAPTER_SLUG: ${{ inputs.chapter_slug }}',
        '  CHAPTER_COUNTRY: ${{ inputs.chapter_country }}',
      ].join('\n'),
    );
    expect(deploy.steps.filter((step) => /^\s*if:/m.test(step))).toEqual([]);
  });

  it('gives secrets only to deploy’s presence check and final deploy command, and deploy-production.mjs stays isolated from proxy/wrangler wrappers', () => {
    const withSecrets = deploy.steps.filter((step) => step.includes('secrets.'));
    expect(withSecrets).toHaveLength(2);
    expect(withSecrets[0]).toContain(
      "CLOUDFLARE_TOKEN_IS_SET: ${{ secrets.CLOUDFLARE_API_TOKEN != '' }}",
    );
    expect(withSecrets[0]).toContain("RESEND_KEY_IS_SET: ${{ secrets.RESEND_API_KEY != '' }}");
    expect(withSecrets[0]).not.toMatch(
      /^\s*(CLOUDFLARE_API_TOKEN|RESEND_API_KEY|FIRST_LEAD_EMAIL):/m,
    );
    expect(withSecrets[1]).toBe(deploy.steps.at(-1));
    expect(deploy.head).not.toMatch(/^env:/m);
    expect(said.split(/^jobs:$/m)[0]).not.toMatch(/^env:/m);
    expect(commandOf(deploy.steps.at(-1) ?? '')).toBe('node scripts/deploy-production.mjs');
    expect(manifest.scripts['deploy:production']).toBe('node scripts/deploy-production.mjs');
    expect(manifest.scripts['build:production']).toBe('node scripts/build-production.mjs');

    const deployCommand = readFileSync(new URL('deploy-production.mjs', import.meta.url), 'utf8');
    expect(deployCommand).not.toMatch(/through-proxy/);
    expect(deployCommand).not.toMatch(/lib\/wrangler/);
    expect(deployCommand).not.toMatch(
      /\bcloudflare\b[^A-Za-z0-9_]*from '\.\/lib\/cloudflare\.mjs'/,
    );
    expect(deployCommand).not.toMatch(/\bbuild\(|\bvite\b|pnpm install/);
    expect(deployCommand).not.toContain('demo.nucleate.app');
    const inOrder = [
      "process.on('SIGINT'",
      "process.on('SIGTERM'",
      'assertNoSymlinksInDirectory(',
      'refusalToDeployToProduction(config)',
      'refusalForProductionArtifact(config)',
      'requireProductionToken(',
      'await ensureProductionDirectory(',
      'patchBuiltProductionConfig(config,',
      'JSON.stringify(trustedDeployRedirect)',
      'runProductionWrangler(deployOfProduction(',
      'rmSync(secretsFile, { force: true })',
      'await verifyProductionLive(',
      'await provisionChapterIfRequested(',
      "process.off('SIGINT'",
      "process.off('SIGTERM'",
    ].map((words) => deployCommand.indexOf(words));
    expect(inOrder).not.toContain(-1);
    expect(inOrder).toEqual(inOrder.toSorted((one, other) => one - other));

    const allCommands = [build, deploy, refusal]
      .flatMap((job) => job.steps)
      .map(commandOf)
      .join('\n');
    expect(allCommands).not.toMatch(/\bwrangler\b|\bcurl\b|api\.cloudflare/i);
  });

  it('reads no cache in build or deploy and leaves no GitHub token in either checkout', () => {
    for (const job of [build, deploy]) {
      const steps = job.steps.join('\n');
      expect(steps, job.named).not.toMatch(/actions\/cache/);
      expect(steps, job.named).toMatch(/^ {2}package-manager-cache: false$/m);
      expect(steps, job.named).toMatch(/^ {2}persist-credentials: false$/m);
    }
  });
});

describe('acceptance from a phone (acceptance.yml)', () => {
  const { said } = fileNamed(acceptanceWorkflow.file);
  const { mergeJob, mergeStep, commentJob, commentStep, rehearsalJob } = acceptanceWorkflow;
  const accept = jobNamed(acceptanceWorkflow.file, 'accept');
  const sendBack = jobNamed(acceptanceWorkflow.file, 'send-back');
  const rehearsal = jobNamed(acceptanceWorkflow.file, 'rehearsal');
  /** @param {{ steps: string[] }} job @param {string} name */
  const stepNamed = (job, name) => job.steps.find((step) => step.startsWith(`name: ${name}\n`));
  const script = 'run: node scripts/acceptance.mjs';
  /** What both acts are told of the repository they run in. */
  const whereItRuns = [
    '  ACCEPTANCE_MAIN: ${{ github.event.repository.default_branch }}',
    '  ACCEPTANCE_AT: ${{ github.server_url }}/${{ github.repository }}',
    '  ACCEPTANCE_REPORT: ${{ runner.temp }}/acceptance.md',
  ];

  it('is started by a closed pull request, by a new comment, and as a rehearsal by a push that changes it', () => {
    expect(under(said, 'on')).toBe(
      [
        '  pull_request:',
        '    types: [closed]',
        '  issue_comment:',
        '    types: [created]',
        '  push:',
        "    branches: ['epic/**', 'story/**']",
        '    paths:',
        '      - .github/workflows/acceptance.yml',
        '      - scripts/acceptance.mjs',
        '      - scripts/demo-checkout.mjs',
        '      - scripts/lib/acceptance.mjs',
        '      - scripts/lib/demo-board.mjs',
        '      - scripts/board.mjs',
        '',
      ].join('\n'),
    );
    expect(under(said, 'permissions')).toBe('  contents: read\n');
  });

  it('is three jobs: a merge accepts, a comment returns, and a rehearsal of both steps', () => {
    const ofFile = fileNamed(acceptanceWorkflow.file).jobs;
    expect(ofFile.map(({ id, head }) => `${id}: ${/^name: (.*)$/m.exec(head)?.[1]}`)).toEqual([
      `accept: ${mergeJob}`,
      `send-back: ${commentJob}`,
      `rehearsal: ${rehearsalJob}`,
    ]);
  });

  it('lets the two jobs that write take turns, drops none that waits, and keeps everything else out of the queue', () => {
    // Without `queue: max` a third change would end the one that waits, without a trace. On the
    // whole workflow, any closed pull request and any comment would take a place in the queue.
    for (const job of [accept, sendBack]) {
      expect(job.head, job.named).toMatch(/^concurrency:\n {2}group: acceptance\n {2}queue: max$/m);
    }
    expect(rehearsal.head).not.toContain('concurrency');
    expect(said.split(/^jobs:$/m)[0]).not.toContain('concurrency');
    expect(said).not.toContain('cancel-in-progress');
  });

  it('accepts only for a pull request from an epic’s branch in this repository that was merged into the default branch', () => {
    const [, condition = ''] = /^if: >-\n((?: {2}.*\n?)+)/m.exec(accept.head) ?? [];
    expect(condition.trim().split(/\s*&&\s*/)).toEqual([
      "github.event_name == 'pull_request'",
      'github.event.pull_request.merged == true',
      'github.event.pull_request.base.ref == github.event.repository.default_branch',
      'github.event.pull_request.head.repo.full_name == github.repository',
      "startsWith(github.event.pull_request.head.ref, 'epic/')",
    ]);
  });

  it('returns a story only for the repository’s owner, on a pull request, for a comment that starts as the command does', () => {
    const [, condition = ''] = /^if: >-\n((?: {2}.*\n?)+)/m.exec(sendBack.head) ?? [];
    expect(condition.trim().split(/\s*&&\s*/)).toEqual([
      "github.event_name == 'issue_comment'",
      'github.event.issue.pull_request',
      "github.event.comment.author_association == 'OWNER'",
      // Without a space after it: `send back: the door` starts the job too, and fails it.
      "startsWith(github.event.comment.body, 'send back')",
    ]);
  });

  it('runs each act as one step, the acceptance script, told what happened through `env` alone', () => {
    // Read whole, so that a step with a condition or anything more is not the step expected here.
    // These names are the ones story 1.5's tests ask GitHub about. Who did it is the person GitHub
    // names, never something typed, and whether the branch is this repository's is GitHub's word.
    expect(stepNamed(accept, mergeStep)).toBe(
      [
        `name: ${mergeStep}`,
        script,
        'env:',
        '  ACCEPTANCE_EVENT: merge',
        '  ACCEPTANCE_BRANCH: ${{ github.event.pull_request.head.ref }}',
        '  ACCEPTANCE_STATE: merged',
        '  ACCEPTANCE_OWN: ${{ github.event.pull_request.head.repo.full_name == github.repository }}',
        '  ACCEPTANCE_BY: ${{ github.event.pull_request.merged_by.login || github.actor }}',
        ...whereItRuns,
      ].join('\n'),
    );
    expect(stepNamed(sendBack, commentStep)).toBe(
      [
        `name: ${commentStep}`,
        script,
        'env:',
        '  ACCEPTANCE_EVENT: comment',
        '  ACCEPTANCE_BRANCH: ${{ steps.pull-request.outputs.branch }}',
        '  ACCEPTANCE_STATE: ${{ steps.pull-request.outputs.state }}',
        '  ACCEPTANCE_OWN: ${{ steps.pull-request.outputs.own }}',
        '  ACCEPTANCE_BY: ${{ github.event.comment.user.login }}',
        '  ACCEPTANCE_COMMENT: ${{ github.event.comment.body }}',
        ...whereItRuns,
      ].join('\n'),
    );
  });

  it('asks GitHub itself for the commented pull request’s branch, its state, and whether the branch is this repository’s', () => {
    const [find = ''] = sendBack.steps;
    expect(find).toMatch(
      /^name: Find the pull request’s branch, and whether it is open or merged\nid: pull-request\n/,
    );
    expect(commandOf(find)).toContain('gh api "repos/$GITHUB_REPOSITORY/pulls/$NUMBER"');
    expect(commandOf(find)).toContain(
      String.raw`"branch=\(.head.ref)\nstate=\(if .merged then "merged" else .state end)\nown=\(.head.repo.full_name == .base.repo.full_name)"`,
    );
    expect(find).toMatch(/\n {2}NUMBER: \$\{\{ github\.event\.issue\.number \}\}$/);
  });

  it('starts both acts from the default branch, whose script is the one that runs', () => {
    for (const job of [accept, sendBack]) {
      const checkout = job.steps.find((step) => step.startsWith('uses: actions/checkout@'));
      expect(checkout, job.named).toMatch(
        /\nwith:\n {2}ref: \$\{\{ github\.event\.repository\.default_branch \}\}$/,
      );
    }
  });

  it('pushes nothing itself and opens no pull request: the script writes a branch, and the last step says so on the pull request', () => {
    for (const [job, number] of /** @type {const} */ ([
      [accept, 'github.event.pull_request.number'],
      [sendBack, 'github.event.issue.number'],
    ])) {
      const commands = job.steps.map(commandOf).join('\n');
      expect(commands, job.named).not.toMatch(/git (push|commit|add|merge)/);
      expect(commands, job.named).not.toMatch(/gh pr (create|merge|review)|\/merge|auto-merge/);
      // What it says is what the script wrote down, posted with GitHub's own token.
      expect(job.steps.at(-1), job.named).toMatch(
        new RegExp(
          String.raw`^name: Say on the pull request .*\nrun: gh pr comment "\$NUMBER" --repo "\$GITHUB_REPOSITORY" --body-file "\$RUNNER_TEMP/acceptance\.md"\nenv:\n {2}GH_TOKEN: \$\{\{ github\.token \}\}\n {2}NUMBER: \$\{\{ ${number.replaceAll('.', String.raw`\.`)} \}\}$`,
        ),
      );
    }
    for (const job of [accept, sendBack, rehearsal]) {
      expect(
        job.steps.filter((step) => /^\s*if:/m.test(step)),
        job.named,
      ).toEqual([]);
    }
  });

  it('rehearses the same two steps on a demo board, where nothing of GitHub’s can be written: no rights, no token left in the checkout', () => {
    expect(rehearsal.head).toMatch(/^if: github\.event_name == 'push'$/m);
    expect(rehearsal.head).not.toContain('permissions');
    expect(rehearsal.steps[0]).toMatch(
      /^uses: actions\/checkout@.*\nwith:\n {2}persist-credentials: false$/,
    );
    // The steps run in the demo checkout the job made, whose `origin` is a folder of that machine.
    expect(commandOf(rehearsal.steps[1] ?? '')).toContain(
      'node scripts/demo-checkout.mjs >> "$GITHUB_OUTPUT"',
    );
    const inTheDemo = 'working-directory: ${{ steps.demo.outputs.checkout }}';
    expect(stepNamed(rehearsal, mergeStep)).toBe(
      `name: ${mergeStep}\n${script}\n${inTheDemo}\nenv:\n  ACCEPTANCE_EVENT: merge\n  ACCEPTANCE_STATE: merged`,
    );
    expect(stepNamed(rehearsal, commentStep)).toMatch(
      new RegExp(
        String.raw`^name: ${commentStep}\n${script}\nworking-directory: .*\nenv:\n {2}ACCEPTANCE_EVENT: comment\n {2}ACCEPTANCE_STATE: open\n {2}ACCEPTANCE_COMMENT: 'send back NA-3: `,
      ),
    );
    // It is told of a repository that is nowhere, in a made-up person's name.
    expect(rehearsal.head).toContain('ACCEPTANCE_BY: a-rehearsal');
    expect(rehearsal.head).toContain('ACCEPTANCE_AT: https://github.example/');
    expect([rehearsal.head, ...rehearsal.steps].join('\n')).not.toMatch(
      /github\.token|GH_TOKEN|gh /,
    );
  });
});
