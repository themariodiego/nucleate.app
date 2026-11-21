import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { lackingOn, passedOn } from './board-evidence.mjs';
import { copyWithDemoBoard } from './demo-board.mjs';

/** @param {[ac: number, result: string][]} recordings in the order QA posted them */
const storyWith = (...recordings) => ({
  comments: [
    { body: 'Started.' },
    ...recordings.map(([ac, result]) => ({
      body: `AC${ac}: ${result}`,
      attachments: [{ ac, result }],
    })),
  ],
});

test('a story nobody has recorded has no criterion that passed', () => {
  expect(passedOn({})).toEqual(new Set());
  expect(passedOn({ comments: [{ body: 'Started.' }] })).toEqual(new Set());
});

test('a criterion counts as its newest recording says, whatever an earlier one said', () => {
  const story = storyWith(
    [1, 'fail'],
    [2, 'pass'],
    [3, 'pass'],
    [4, 'fail'],
    // Recorded again: the first now passes, the second no longer does.
    [1, 'pass'],
    [2, 'fail'],
  );

  expect(passedOn(story)).toEqual(new Set([1, 3]));
});

test('a story that waits for acceptance, or is accepted, lacks each criterion its newest recording did not pass', () => {
  const recorded = storyWith([1, 'pass'], [2, 'fail'], [3, 'pass'], [2, 'pass'], [3, 'fail']);

  expect(lackingOn({ ...recorded, status: 'In Acceptance' }, 4)).toEqual([3, 4]);
  expect(lackingOn({ ...recorded, status: 'Done' }, 4)).toEqual([3, 4]);
  expect(lackingOn({ ...recorded, status: 'Done' }, 2)).toEqual([]);
});

test('a story that is not finished lacks nothing: it is held to what was recorded of it, criterion by criterion', () => {
  const recorded = storyWith([1, 'pass'], [2, 'fail']);

  for (const status of ['New', 'In Progress', 'In Review', 'In QA']) {
    expect(lackingOn({ ...recorded, status }, 4), status).toEqual([]);
  }
  expect(lackingOn(recorded, 4), 'a story with no column').toEqual([]);
});

let copy = '';
afterEach(() => {
  rmSync(copy, { recursive: true, force: true });
});

test('it counts as the board’s own page counts: of one story, both say the same', () => {
  copy = copyWithDemoBoard();
  const board = (/** @type {string[]} */ ...args) =>
    execFileSync('node', ['scripts/board.mjs', ...args], { cwd: copy, encoding: 'utf8' });
  const record = (/** @type {number} */ ac, /** @type {string} */ result) =>
    board(
      'evidence',
      'NA-5',
      '--ac',
      `${ac}`,
      '--result',
      result,
      '--url',
      'https://gallery.example/na-5/',
    );
  record(1, 'fail');
  record(2, 'pass');
  record(3, 'pass');
  record(1, 'pass');
  record(2, 'fail');

  /** @type {unknown} */
  const listed = JSON.parse(board('list', '--json'));
  const stories = /** @type {(import('./board-evidence.mjs').Recorded & { key: string })[]} */ (
    listed
  );
  const passed = passedOn(stories.find(({ key }) => key === 'NA-5') ?? {});
  const row = readFileSync(join(copy, 'docs/tracker/board.md'), 'utf8')
    .split('\n')
    .find((line) => line.startsWith('| NA-5 '));

  expect(passed).toEqual(new Set([1, 3]));
  expect(row).toContain(`| ${passed.size}/3 pass`);
});
