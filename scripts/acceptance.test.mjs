import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { demoCheckout } from './lib/demo-board.mjs';

// The demo board: of Epic 1, NA-3 and NA-4 wait for acceptance, NA-5 is in QA and NA-6 is new.
// NA-7 waits too, and belongs to Epic 2. It lies in a checkout whose `origin` is a stand-in for
// GitHub in a folder of this machine, with the branch `main` and the branches of both epics.
// Each test starts git and Node some dozens of times, and one waits two seconds between two
// pushes. On a machine with two busy processors that is seconds, not the five a test gets.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

/** @type {ReturnType<typeof demoCheckout>} */
let demo;
beforeEach(() => {
  demo = demoCheckout();
});
afterEach(() => {
  rmSync(demo.home, { recursive: true, force: true });
});

const repository = 'https://github.example/demo/nucleate.app';
/** What the product owner is told is written here, as GitHub's step posts it on the pull request. */
const report = () => join(demo.home, 'said.md');
const told = () => readFileSync(report(), 'utf8');

/**
 * Runs the step GitHub runs, told what happened.
 * @param {Record<string, string>} happened
 * @param {string} [checkout] the checkout it runs in, where that is not the demo's own
 */
function acceptance(happened, checkout = demo.checkout) {
  const env = {
    PATH: process.env.PATH ?? '',
    ACCEPTANCE_MAIN: 'main',
    ACCEPTANCE_AT: repository,
    ACCEPTANCE_REPORT: report(),
    ...happened,
  };
  return spawnSync('node', ['scripts/acceptance.mjs'], {
    cwd: checkout,
    env,
    encoding: 'utf8',
  });
}
/** A person merged the pull request of Epic 1. */
const merged = {
  ACCEPTANCE_EVENT: 'merge',
  ACCEPTANCE_BRANCH: 'epic/1-first-things',
  ACCEPTANCE_STATE: 'merged',
  ACCEPTANCE_OWN: 'true',
  ACCEPTANCE_BY: 'demo-owner',
};
/** A person commented on the pull request of Epic 1, which is open unless said otherwise. */
const commented = (/** @type {string} */ words, state = 'open') => ({
  ...merged,
  ACCEPTANCE_EVENT: 'comment',
  ACCEPTANCE_STATE: state,
  ACCEPTANCE_COMMENT: words,
});

/** Asks the stand-in for GitHub. @param {string[]} args */
const onGitHub = (...args) =>
  execFileSync('git', args, { cwd: demo.origin, encoding: 'utf8' }).trim();
const branches = () => onGitHub('branch', '--format=%(refname:short)').split('\n').sort();
const tipOf = (/** @type {string} */ branch) => onGitHub('rev-parse', `refs/heads/${branch}`);

/** @typedef {{ key: string, type: string, status: string, comments?: { author: string, role: string, body: string }[] }} Item */
/** The stories of the board that a branch of the stand-in holds. @param {string} branch */
function stories(branch) {
  /** @type {unknown} */
  const board = JSON.parse(onGitHub('show', `${branch}:docs/tracker/board.json`));
  return /** @type {{ items: Item[] }} */ (board).items.filter(({ type }) => type === 'Story');
}
const columns = (/** @type {string} */ branch) =>
  Object.fromEntries(stories(branch).map(({ key, status }) => [key, status]));
const lastCommentOn = (/** @type {string} */ key, /** @type {string} */ branch) =>
  stories(branch)
    .find((story) => story.key === key)
    ?.comments?.at(-1);
const untouched = {
  'NA-3': 'In Acceptance',
  'NA-4': 'In Acceptance',
  'NA-5': 'In QA',
  'NA-6': 'New',
  'NA-7': 'In Acceptance',
};
const everyBranchAsItWas = () => {
  expect(branches()).toEqual(['epic/1-first-things', 'epic/2-second-things', 'main']);
  for (const branch of branches()) expect(columns(branch)).toEqual(untouched);
};

/** A person merges a branch of the stand-in into its `main`, as the follow-up pull request does. */
function mergeIntoMain(/** @type {string} */ branch) {
  const clone = join(demo.home, `merge-${branch.replaceAll('/', '-')}`);
  const git = (/** @type {string[]} */ ...args) =>
    execFileSync('git', ['-c', 'user.name=demo', '-c', 'user.email=demo@nucleate.test', ...args], {
      cwd: clone,
      encoding: 'utf8',
    });
  execFileSync('git', ['clone', '--quiet', demo.origin, clone]);
  git('merge', '--quiet', '--no-ff', '-m', `Merge ${branch}`, `origin/${branch}`);
  git('push', '--quiet', 'origin', 'main');
}

/**
 * A checkout as GitHub's own action makes one for a job: the newest commit of `main` and nothing
 * before it. Each run of a job starts from a new one.
 * @param {string} name
 */
function oneCommitCheckout(name) {
  const clone = join(demo.home, name);
  // Git cuts a clone's history only when it is asked over a transport, which a bare path is not.
  const from = `file://${demo.origin}`;
  execFileSync('git', ['clone', '--quiet', '--depth', '1', '--branch', 'main', from, clone]);
  execFileSync('git', ['config', 'commit.gpgsign', 'false'], { cwd: clone });
  const said = (/** @type {string[]} */ ...args) =>
    execFileSync('git', args, { cwd: clone, encoding: 'utf8' }).trim();
  // The test is of a checkout that knows one commit: it says so itself before it is used.
  expect(said('rev-parse', '--is-shallow-repository')).toBe('true');
  expect(said('rev-list', '--count', 'HEAD')).toBe('1');
  return clone;
}

/** Something else reaches a branch of the stand-in: a commit that does not touch the board. */
function moveOn(/** @type {string} */ branch) {
  const clone = join(demo.home, `move-${branch.replaceAll('/', '-')}-${Date.now()}`);
  execFileSync('git', ['clone', '--quiet', '--branch', branch, demo.origin, clone]);
  writeFileSync(join(clone, 'notes.md'), 'Other work.\n');
  execFileSync('git', ['add', 'notes.md'], { cwd: clone });
  const asDemo = ['-c', 'user.name=demo', '-c', 'user.email=demo@nucleate.test'];
  execFileSync('git', [...asDemo, 'commit', '--quiet', '-m', 'Other work'], { cwd: clone });
  execFileSync('git', ['push', '--quiet', 'origin', branch], { cwd: clone });
}

describe('a merge of an epic’s pull request', () => {
  test('moves its stories that wait for acceptance to Done under the merger’s name, on a branch of its own, and leaves `main` as it was', () => {
    const main = tipOf('main');
    const ran = acceptance(merged);

    expect(ran.status, ran.stderr).toBe(0);
    expect(branches()).toContain('accept/epic-1');
    expect(columns('accept/epic-1')).toEqual({ ...untouched, 'NA-3': 'Done', 'NA-4': 'Done' });
    for (const key of ['NA-3', 'NA-4']) {
      expect(lastCommentOn(key, 'accept/epic-1')).toMatchObject({
        author: 'demo-owner',
        role: 'PO',
      });
      expect(lastCommentOn(key, 'accept/epic-1')?.body).toContain(
        'Accepted with the merge of Epic 1.',
      );
    }
    // The page the product owner reads says so too, without anyone rendering it.
    const page = onGitHub('show', 'accept/epic-1:docs/tracker/board.md');
    expect(page).toContain('## Epic 1: First things (2/4 done)');
    expect(page).toContain('| NA-3 | 1.1 Open the door | Done |');
    // Nothing was pushed to `main`, which takes nothing but a pull request a person opens.
    expect(tipOf('main')).toBe(main);
    expect(columns('main')).toEqual(untouched);
  });

  test('writes one commit on top of `main`, in the merger’s name, that holds the board and nothing else', () => {
    acceptance(merged);

    expect(onGitHub('rev-parse', 'accept/epic-1^')).toBe(tipOf('main'));
    expect(onGitHub('log', '-1', '--format=%an <%ae>: %s', 'accept/epic-1')).toBe(
      'demo-owner <demo-owner@users.noreply.github.com>: Accept the stories of Epic 1',
    );
    expect(onGitHub('diff', '--name-only', 'main', 'accept/epic-1').split('\n')).toEqual([
      'docs/tracker/board.json',
      'docs/tracker/board.md',
    ]);
  });

  test('tells the product owner what waits and where, with one link that opens the pull request', () => {
    const ran = acceptance(merged);

    const wrote =
      'Epic 1: NA-3 and NA-4 are Done under the name of demo-owner, on the branch accept/epic-1.';
    expect(ran.stdout).toContain(wrote);
    // What is posted on the pull request starts with what is left to press, and what was done
    // comes after the two presses: nobody who stops at the first line believes he is finished.
    const [first, , one, two, , done] = told().split('\n');
    expect(first).toBe('**Two presses are left: the board’s change is not on `main` yet.**');
    expect(one).toContain(
      `1. [Open its pull request](${repository}/compare/main...accept/epic-1?quick_pull=1&title=Accept+the+stories+of+Epic+1&`,
    );
    expect(two).toBe('2. When its check is green, press **Merge pull request**.');
    expect(done).toContain(wrote);
    // Off GitHub nothing is written as a note on a job.
    expect(ran.stdout).not.toContain('::notice');
  });

  test('on GitHub, says what it wrote in a note on the job, and in the run’s summary', () => {
    const summary = join(demo.home, 'summary.md');
    const ran = acceptance({ ...merged, GITHUB_ACTIONS: 'true', GITHUB_STEP_SUMMARY: summary });

    expect(ran.stdout).toContain(
      '::notice title=Acceptance::Epic 1: NA-3 and NA-4 are Done under the name of demo-owner, on the branch accept/epic-1.',
    );
    expect(readFileSync(summary, 'utf8')).toBe(`${told()}\n`);
  });

  test('run again while its branch waits, changes nothing: the branch stays as the pull request has it', () => {
    acceptance(merged);
    const waiting = tipOf('accept/epic-1');

    const again = acceptance(merged);

    expect(again.status, again.stderr).toBe(0);
    expect(tipOf('accept/epic-1')).toBe(waiting);
    expect(told()).toContain('The board’s change already waits on the branch accept/epic-1');
    expect(told()).toContain(`${repository}/compare/main...accept/epic-1?quick_pull=1`);
  });

  test('run again after its branch was merged, has nothing left to do', () => {
    acceptance(merged);
    mergeIntoMain('accept/epic-1');
    const main = tipOf('main');

    const again = acceptance(merged);

    expect(again.status, again.stderr).toBe(0);
    expect(told()).toBe('No story of Epic 1 waits for acceptance. Nothing changed.');
    expect(tipOf('main')).toBe(main);
    expect(columns('main')).toEqual({ ...untouched, 'NA-3': 'Done', 'NA-4': 'Done' });
  });

  test('from a checkout that holds one commit, as GitHub’s action makes it, writes its branch whole; run again from another, it finds the branch waiting', () => {
    // `main` has a history, as the real one has: the checkout gets its newest commit alone.
    moveOn('main');
    const main = tipOf('main');

    const ran = acceptance(merged, oneCommitCheckout('first-run'));

    expect(ran.status, ran.stderr).toBe(0);
    expect(tipOf('main')).toBe(main);
    expect(onGitHub('rev-parse', 'accept/epic-1^')).toBe(main);
    expect(columns('accept/epic-1')).toEqual({ ...untouched, 'NA-3': 'Done', 'NA-4': 'Done' });
    expect(onGitHub('diff', '--name-only', 'main', 'accept/epic-1').split('\n')).toEqual([
      'docs/tracker/board.json',
      'docs/tracker/board.md',
    ]);
    // What GitHub holds is whole: the branch with all of `main` under it, and nothing cut short.
    expect(onGitHub('rev-list', '--count', 'accept/epic-1')).toBe('3');
    expect(onGitHub('rev-parse', '--is-shallow-repository')).toBe('false');
    expect(told().split('\n')[0]).toBe(
      '**Two presses are left: the board’s change is not on `main` yet.**',
    );

    // A job that is run again starts from a new checkout, which knows nothing of the first.
    const waiting = tipOf('accept/epic-1');
    const again = acceptance(merged, oneCommitCheckout('second-run'));

    expect(again.status, again.stderr).toBe(0);
    expect(tipOf('accept/epic-1')).toBe(waiting);
    expect(told()).toContain('The board’s change already waits on the branch accept/epic-1');
  });

  test('run again after `main` has moved on, builds its branch anew on the newest `main`', () => {
    acceptance(merged);
    moveOn('main');

    const again = acceptance(merged);

    expect(again.status, again.stderr).toBe(0);
    expect(onGitHub('rev-parse', 'accept/epic-1^')).toBe(tipOf('main'));
    expect(columns('accept/epic-1')).toEqual({ ...untouched, 'NA-3': 'Done', 'NA-4': 'Done' });
    expect(onGitHub('show', 'accept/epic-1:notes.md')).toBe('Other work.');
  });

  test.each([
    ['accept/epic-1', 'accept/epic-2'],
    ['accept/epic-2', 'accept/epic-1'],
  ])(
    'of a second epic, while the first one’s branch still waits, writes a branch of its own: %s and %s merge in that order',
    (first, second) => {
      acceptance(merged);
      const ran = acceptance({ ...merged, ACCEPTANCE_BRANCH: 'epic/2-second-things' });

      expect(ran.status, ran.stderr).toBe(0);
      expect(columns('accept/epic-1')).toEqual({ ...untouched, 'NA-3': 'Done', 'NA-4': 'Done' });
      expect(columns('accept/epic-2')).toEqual({ ...untouched, 'NA-7': 'Done' });
      // Git joins them without a conflict, as GitHub must for the second pull request to get its
      // check: neither the board nor its page has a line that both change.
      mergeIntoMain(first);
      mergeIntoMain(second);
      expect(columns('main')).toEqual({
        ...untouched,
        'NA-3': 'Done',
        'NA-4': 'Done',
        'NA-7': 'Done',
      });
      // And the page that the join left is the page the board itself would write.
      const clone = join(demo.home, 'read');
      execFileSync('git', ['clone', '--quiet', demo.origin, clone]);
      const joined = readFileSync(join(clone, 'docs/tracker/board.md'), 'utf8');
      execFileSync('node', ['scripts/board.mjs', 'render'], { cwd: clone });
      expect(readFileSync(join(clone, 'docs/tracker/board.md'), 'utf8')).toBe(joined);
    },
  );

  test('with no story waiting changes nothing and writes no branch', () => {
    acceptance(merged);
    mergeIntoMain('accept/epic-1');
    onGitHub('branch', '-D', 'accept/epic-1');

    const ran = acceptance(merged);

    expect(ran.status).toBe(0);
    expect(ran.stdout).toContain('No story of Epic 1 waits for acceptance. Nothing changed.');
    expect(branches()).not.toContain('accept/epic-1');
  });

  test.each([
    ['epic/1-hotfix', 'is not the branch of Epic 1, which is "epic/1-first-things"'],
    ['epic/1-first-things-2', 'is not the branch of Epic 1, which is "epic/1-first-things"'],
    ['epic/9-nothing', 'The board has no Epic 9'],
  ])(
    'from the branch %s is refused: a merge accepts from the one branch of its epic',
    (branch, why) => {
      const ran = acceptance({ ...merged, ACCEPTANCE_BRANCH: branch });

      expect(ran.status).toBe(1);
      expect(ran.stderr).toContain(why);
      everyBranchAsItWas();
    },
  );

  test('of a branch that is no epic’s changes nothing', () => {
    const ran = acceptance({ ...merged, ACCEPTANCE_BRANCH: 'story/na-3' });

    expect(ran.status).toBe(0);
    expect(ran.stdout).toContain('"story/na-3" is not the branch of an epic. Nothing changed.');
    everyBranchAsItWas();
  });

  test('from a branch of the right name in another repository is refused', () => {
    const ran = acceptance({ ...merged, ACCEPTANCE_OWN: 'false' });

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain('is not in this repository');
    everyBranchAsItWas();
  });
});

describe('a comment that returns a story', () => {
  const words = 'send back NA-3: The door sticks.\nPlane its top edge.';

  test('on an open pull request moves it to In Progress on the epic’s own branch, with the reason as the last word on its ticket', () => {
    const ran = acceptance(commented(words));

    expect(ran.status, ran.stderr).toBe(0);
    expect(columns('epic/1-first-things')).toEqual({ ...untouched, 'NA-3': 'In Progress' });
    expect(lastCommentOn('NA-3', 'epic/1-first-things')).toMatchObject({
      author: 'demo-owner',
      role: 'PO',
    });
    expect(lastCommentOn('NA-3', 'epic/1-first-things')?.body).toContain(
      'The door sticks.\nPlane its top edge.',
    );
    expect(told()).toBe(
      '**NA-3 is back In Progress, as demo-owner asked, on the branch epic/1-first-things.** Its reason is the last comment on its ticket: the builder’s to-do list.',
    );
    // Nothing else moved, and no other branch was written.
    expect(branches()).toEqual(['epic/1-first-things', 'epic/2-second-things', 'main']);
    expect(columns('main')).toEqual(untouched);
  });

  test('is written on top of whatever reached the epic’s branch meanwhile: the push is tried again on the newest', () => {
    // Just before the step's first push, other work reaches the branch, as a builder's push would.
    const hook = join(demo.checkout, '.git/hooks/pre-push');
    const other = join(demo.home, 'other');
    execFileSync('git', [
      'clone',
      '--quiet',
      '--branch',
      'epic/1-first-things',
      demo.origin,
      other,
    ]);
    writeFileSync(join(other, 'notes.md'), 'Other work.\n');
    execFileSync('git', ['add', 'notes.md'], { cwd: other });
    const asDemo = ['-c', 'user.name=demo', '-c', 'user.email=demo@nucleate.test'];
    execFileSync('git', [...asDemo, 'commit', '--quiet', '-m', 'Other work'], { cwd: other });
    writeFileSync(
      hook,
      `#!/bin/sh\nif [ ! -e "${other}/pushed" ]; then touch "${other}/pushed"; unset GIT_DIR GIT_WORK_TREE; git -C "${other}" push --quiet origin HEAD; fi\n`,
    );
    chmodSync(hook, 0o755);

    const ran = acceptance(commented(words));

    expect(ran.status, ran.stderr).toBe(0);
    expect(onGitHub('show', 'epic/1-first-things:notes.md')).toBe('Other work.');
    expect(columns('epic/1-first-things')).toEqual({ ...untouched, 'NA-3': 'In Progress' });
    // One return, not two: the first try was thrown away with its checkout.
    const returns = stories('epic/1-first-things')
      .find(({ key }) => key === 'NA-3')
      ?.comments?.filter(({ role }) => role === 'PO');
    expect(returns).toHaveLength(1);
  });

  test('on a merged pull request returns it on a branch of its own, from `main`, for a pull request', () => {
    acceptance(merged);
    mergeIntoMain('accept/epic-1');
    const main = tipOf('main');

    const ran = acceptance(commented(words, 'merged'));

    expect(ran.status, ran.stderr).toBe(0);
    expect(onGitHub('rev-parse', 'return/na-3^')).toBe(main);
    expect(columns('return/na-3')).toEqual({ ...untouched, 'NA-3': 'In Progress', 'NA-4': 'Done' });
    expect(lastCommentOn('NA-3', 'return/na-3')?.body).toContain('The door sticks.');
    expect(tipOf('main')).toBe(main);
    expect(columns('epic/1-first-things')).toEqual(untouched);
    expect(told().split('\n')[0]).toBe(
      '**Two presses are left: the board’s change is not on `main` yet.**',
    );
    expect(told()).toContain(
      '\nNA-3 is back In Progress, as demo-owner asked, on the branch return/na-3. After the second press',
    );
    expect(told()).toContain(
      `${repository}/compare/main...return/na-3?quick_pull=1&title=Return+NA-3`,
    );
  });

  test('on a merged pull request whose acceptance still waits, is built on that acceptance: one pull request brings both, and the other is left with nothing to do', () => {
    acceptance(merged);
    const accepted = tipOf('accept/epic-1');

    const ran = acceptance(commented(words, 'merged'));

    expect(ran.status, ran.stderr).toBe(0);
    expect(onGitHub('rev-parse', 'return/na-3^')).toBe(accepted);
    expect(tipOf('accept/epic-1')).toBe(accepted);
    expect(columns('return/na-3')).toEqual({ ...untouched, 'NA-3': 'In Progress', 'NA-4': 'Done' });
    expect(told()).toContain(
      'It is built on the branch accept/epic-1, which still waits: this one pull request brings both.',
    );
    // Merged alone, it brings the acceptance with it, and the acceptance's own branch then merges
    // without a word.
    mergeIntoMain('return/na-3');
    expect(columns('main')).toEqual({ ...untouched, 'NA-3': 'In Progress', 'NA-4': 'Done' });
    expect(onGitHub('merge-base', '--is-ancestor', accepted, 'main')).toBe('');
    // And run again, the return changes nothing: the story is no longer waiting or Done.
    expect(acceptance(commented(words, 'merged')).status).toBe(1);
  });

  test('on a pull request that was closed without being merged is refused', () => {
    const ran = acceptance(commented(words, 'closed'));

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain('was closed without being merged');
    everyBranchAsItWas();
  });

  test.each([
    'send back NA-3',
    'send back NA-3:',
    'send back: The door sticks.',
    'send back the door, it sticks',
    'Send back na3: The door sticks.',
  ])('and is not the command whole fails, so that nobody believes it went back: %j', (slip) => {
    const ran = acceptance(commented(slip));

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(
      'is not `send back NA-<number>: <reason>`. No story was returned.',
    );
    everyBranchAsItWas();
  });

  test.each([
    [
      'a story of another epic',
      'send back NA-7: The path floods.',
      'NA-7 is not a story of Epic 1',
    ],
    [
      'a story that is not waiting for acceptance',
      'send back NA-5: Too stiff.',
      'PO may not move NA-5',
    ],
    ['a story that does not exist', 'send back NA-99: Why not.', 'NA-99 is not a story of Epic 1'],
    ['a reason that would be read as an option', 'send back NA-3: --role QA', 'two dashes'],
  ])('and names %s is refused, and says why', (_, slip, why) => {
    const ran = acceptance(commented(slip));

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain(why);
    everyBranchAsItWas();
  });

  test('on a pull request that is not an epic’s is refused: nothing went back', () => {
    const ran = acceptance({ ...commented(words), ACCEPTANCE_BRANCH: 'story/na-3' });

    expect(ran.status).toBe(1);
    expect(ran.stderr).toContain('"story/na-3", which is not the branch of an epic');
    everyBranchAsItWas();
  });
});

test('any other comment changes nothing', () => {
  const ran = acceptance(commented('Looks good so far. I may send back NA-3 later.'));

  expect(ran.status).toBe(0);
  everyBranchAsItWas();
});

test('nothing is done in nobody’s name, or for an event it does not know', () => {
  expect(acceptance({ ...merged, ACCEPTANCE_BY: '' }).status).toBe(1);
  expect(acceptance({ ...merged, ACCEPTANCE_EVENT: 'push' }).status).toBe(1);
  expect(acceptance({ ...merged, ACCEPTANCE_STATE: 'open' }).status).toBe(1);
  everyBranchAsItWas();
});

test('a checkout of the real repository is refused anywhere but on GitHub, where a person’s own act started it', () => {
  // A checkout whose `origin` is no folder of this machine. Nothing is asked of that address.
  execFileSync('git', ['remote', 'set-url', 'origin', 'https://github.example/demo/nucleate.app'], {
    cwd: demo.checkout,
  });

  const refused = acceptance(merged);

  expect(refused.status).toBe(1);
  expect(refused.stderr).toContain('Only a person accepts or returns a story');
  everyBranchAsItWas();
});
