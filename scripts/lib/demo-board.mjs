import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** @param {string} key @param {number} number @param {string} title */
const epic = (key, number, title) => ({ key, type: 'Epic', number, title, parent: null });
/** @param {string} key @param {string} story @param {string} title @param {string} parent @param {string} status */
const story = (key, story, title, parent, status) => ({
  key,
  type: 'Story',
  story,
  title,
  parent,
  status,
});

/** A small board of invented stories, each in a known column, whatever the real board says today. */
const demoBoard = {
  project: { key: 'NA', name: 'demo' },
  items: [
    epic('NA-1', 1, 'First things'),
    story('NA-3', '1.1', 'Open the door', 'NA-1', 'In Acceptance'),
    story('NA-4', '1.2', 'Paint the door', 'NA-1', 'In Acceptance'),
    story('NA-5', '1.3', 'Oil the hinges', 'NA-1', 'In QA'),
    story('NA-6', '1.4', 'Fit a bell', 'NA-1', 'New'),
    epic('NA-2', 2, 'Second things'),
    story('NA-7', '2.1', 'Lay the path', 'NA-2', 'In Acceptance'),
  ],
};

/** Puts the project's scripts and the demo board in a folder. @param {string} folder */
function place(folder) {
  cpSync(fileURLToPath(new URL('..', import.meta.url)), join(folder, 'scripts'), {
    recursive: true,
  });
  mkdirSync(join(folder, 'docs/tracker'), { recursive: true });
  // Written as the board's own script writes it, a value to a line.
  writeFileSync(join(folder, 'docs/tracker/board.json'), `${JSON.stringify(demoBoard, null, 2)}\n`);
}

/**
 * Makes a folder outside any checkout with the project's scripts and the demo board in it, and
 * answers with where. A test changes this board with the board's own commands, as it could never
 * change the real one: only a person accepts or returns a story.
 */
export function copyWithDemoBoard() {
  const copy = mkdtempSync(join(tmpdir(), 'nucleate-board-'));
  place(copy);
  return copy;
}

/** The branches of the demo board's two epics, by the rule of `branchOf` in acceptance.mjs. */
export const demoEpicBranches = ['epic/1-first-things', 'epic/2-second-things'];

/**
 * The demo board in a checkout of its own, with a stand-in for GitHub beside it: an empty
 * repository in a folder of this machine that is the checkout's `origin`, and holds the branch
 * `main` and the branches of the two epics, all at the one commit. The acceptance step, which
 * writes the board's change to a branch of `origin`, is tried here: on a builder's machine by the
 * tests, and on GitHub's machine by the rehearsal. Nothing in it can reach GitHub.
 */
export function demoCheckout() {
  const home = mkdtempSync(join(tmpdir(), 'nucleate-board-'));
  const [origin, checkout] = [join(home, 'github.git'), join(home, 'checkout')];
  mkdirSync(checkout);
  place(checkout);
  // As in the real repository, the board's page is there from the first commit.
  execFileSync('node', ['scripts/board.mjs', 'render'], { cwd: checkout, stdio: 'ignore' });
  const git = (/** @type {string} */ at, /** @type {string[]} */ ...args) =>
    execFileSync('git', args, { cwd: at, stdio: ['ignore', 'pipe', 'pipe'] });
  git(home, 'init', '--quiet', '--bare', '--initial-branch=main', origin);
  git(checkout, 'init', '--quiet', '--initial-branch=main');
  // Whatever the machine's own settings say, nothing here is signed with anybody's key.
  git(checkout, 'config', 'commit.gpgsign', 'false');
  git(checkout, 'add', '.');
  const asDemo = ['-c', 'user.name=demo', '-c', 'user.email=demo@nucleate.test'];
  git(checkout, ...asDemo, 'commit', '--quiet', '-m', 'A demo board');
  git(checkout, 'remote', 'add', 'origin', origin);
  git(checkout, 'push', '--quiet', 'origin', 'main', ...demoEpicBranches.map((to) => `main:${to}`));
  return { home, checkout, origin };
}
