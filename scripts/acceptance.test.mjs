import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { copyWithDemoBoard } from './lib/demo-board.mjs';

// The demo board: of Epic 1, NA-3 and NA-4 wait for acceptance, NA-5 is in QA and NA-6 is new.
// NA-7 waits too, and belongs to Epic 2.
let copy = '';
beforeEach(() => {
  copy = copyWithDemoBoard();
});
afterEach(() => {
  rmSync(copy, { recursive: true, force: true });
});

/** Runs the step GitHub runs, told what happened. @param {Record<string, string>} happened */
function acceptance(happened) {
  const env = { PATH: process.env.PATH ?? '', ...happened };
  return spawnSync('node', ['scripts/acceptance.mjs'], { cwd: copy, env, encoding: 'utf8' });
}
const merged = {
  ACCEPTANCE_EVENT: 'merge',
  ACCEPTANCE_BRANCH: 'epic/1-foundations',
  ACCEPTANCE_BY: 'demo-owner',
};
const commented = (/** @type {string} */ words) => ({
  ...merged,
  ACCEPTANCE_EVENT: 'comment',
  ACCEPTANCE_COMMENT: words,
});

/** @typedef {{ key: string, status: string, comments?: { author: string, role: string, body: string }[] }} Story */
/** Every story of the demo board, read with the board's own command. */
function stories() {
  /** @type {unknown} */
  const listed = JSON.parse(
    execFileSync('node', ['scripts/board.mjs', 'list', '--json'], { cwd: copy, encoding: 'utf8' }),
  );
  return /** @type {Story[]} */ (listed);
}
const columns = () => Object.fromEntries(stories().map(({ key, status }) => [key, status]));
const lastCommentOn = (/** @type {string} */ key) =>
  stories()
    .find((story) => story.key === key)
    ?.comments?.at(-1);
const untouched = {
  'NA-3': 'In Acceptance',
  'NA-4': 'In Acceptance',
  'NA-5': 'In QA',
  'NA-6': 'New',
  'NA-7': 'In Acceptance',
};

test('a merge of an epic’s pull request moves its stories that wait for acceptance to Done, under the merger’s name', () => {
  const ran = acceptance(merged);

  expect(ran.status).toBe(0);
  expect(columns()).toEqual({ ...untouched, 'NA-3': 'Done', 'NA-4': 'Done' });
  for (const key of ['NA-3', 'NA-4']) {
    expect(lastCommentOn(key)).toMatchObject({ author: 'demo-owner', role: 'PO' });
    expect(lastCommentOn(key)?.body).toContain('Accepted with the merge of Epic 1.');
  }
  // The page the product owner reads says so too, without anyone rendering it.
  const page = readFileSync(join(copy, 'docs/tracker/board.md'), 'utf8');
  expect(page).toContain('## Epic 1: First things (2/4 done)');
  expect(page).toContain('| NA-3 | 1.1 Open the door | Done |');
});

test('a second merge, and a merge of a branch that is no epic’s, change nothing', () => {
  acceptance(merged);
  const after = columns();

  expect(acceptance(merged).stdout).toContain('No story of Epic 1 waits for acceptance.');
  expect(acceptance({ ...merged, ACCEPTANCE_BRANCH: 'story/na-3' }).status).toBe(0);
  expect(columns()).toEqual(after);
});

test('a comment that returns a story moves it to In Progress with the reason as the last word on its ticket', () => {
  const ran = acceptance(commented('send back NA-3: The door sticks.\nPlane its top edge.'));

  expect(ran.status).toBe(0);
  expect(columns()).toEqual({ ...untouched, 'NA-3': 'In Progress' });
  expect(lastCommentOn('NA-3')).toMatchObject({ author: 'demo-owner', role: 'PO' });
  expect(lastCommentOn('NA-3')?.body).toContain('The door sticks.\nPlane its top edge.');
});

test('any other comment changes nothing', () => {
  const ran = acceptance(commented('Looks good so far. I may send back NA-3 later.'));

  expect(ran.status).toBe(0);
  expect(columns()).toEqual(untouched);
});

test.each([
  ['a story of another epic', 'send back NA-7: The path floods.', 'NA-7 is not a story of Epic 1'],
  [
    'a story that is not waiting for acceptance',
    'send back NA-5: Too stiff.',
    'PO may not move NA-5',
  ],
  ['a story that does not exist', 'send back NA-99: Why not.', 'NA-99 is not a story of Epic 1'],
  ['a reason that would be read as an option', 'send back NA-3: --role QA', 'two dashes'],
])('a comment that names %s is refused, and says why', (_, words, why) => {
  const ran = acceptance(commented(words));

  expect(ran.status).toBe(1);
  expect(ran.stderr).toContain(why);
  expect(columns()).toEqual(untouched);
});

test('nothing is done in nobody’s name, or for an event it does not know', () => {
  expect(acceptance({ ...merged, ACCEPTANCE_BY: '' }).status).toBe(1);
  expect(acceptance({ ...merged, ACCEPTANCE_EVENT: 'push' }).status).toBe(1);
  expect(columns()).toEqual(untouched);
});

test('the board of a checkout is refused anywhere but on GitHub, where a person’s own act started it', () => {
  mkdirSync(join(copy, '.git'));

  const refused = acceptance(merged);

  expect(refused.status).toBe(1);
  expect(refused.stderr).toContain('Only a person accepts or returns a story');
  expect(columns()).toEqual(untouched);
  expect(acceptance({ ...merged, GITHUB_ACTIONS: 'true' }).status).toBe(0);
});
