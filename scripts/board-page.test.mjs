import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { copyWithDemoBoard } from './lib/demo-board.mjs';

// The page the product owner reads on a phone, docs/tracker/board.md, as the board writes it.
// The demo board: of Epic 1, NA-3 and NA-4 wait for acceptance, NA-5 is in QA and NA-6 is new.
// Of Epic 2, NA-7 waits.
let copy = '';
beforeEach(() => {
  copy = copyWithDemoBoard();
});
afterEach(() => {
  rmSync(copy, { recursive: true, force: true });
});
const board = (/** @type {string[]} */ ...args) =>
  execFileSync('node', ['scripts/board.mjs', ...args], { cwd: copy, encoding: 'utf8' });
const page = () => readFileSync(join(copy, 'docs/tracker/board.md'), 'utf8');
/** What the page says under an epic's heading, before its table. @param {number} epic */
const underEpic = (epic) =>
  (page().split(/^## /m)[epic] ?? '').split('\n| Key |')[0]?.split('\n').slice(1).join('\n').trim();

test('the page says nothing of when it was written: the same board is the same page, on any branch at any time', () => {
  board('render');

  // A line with the minute in it is a line that every branch changes, and two branches that both
  // touched the board then conflict there. A pull request in conflict gets no check.
  expect(page()).not.toMatch(/\d{4}-\d{2}-\d{2}|\d{2}:\d{2}|Updated/);
  expect(page().split('\n').slice(0, 3)).toEqual([
    '# demo board',
    '',
    'What waits for you is the line in bold under its epic. Change the board with `node scripts/board.mjs`, never by hand.',
  ]);
});

test('under each epic, the page says first what waits for the product owner, with the link to its videos', () => {
  board('gallery', 'NA-3', '--url', 'https://gallery.example/na-3/');

  expect(underEpic(1)).toBe(
    '**Waiting for you: NA-3 ([watch](https://gallery.example/na-3/)) and NA-4.** Merge this epic’s pull request to accept them, or comment `send back NA-3: your reason` on it to return one.',
  );
  expect(underEpic(2)).toBe(
    '**Waiting for you: NA-7.** Merge this epic’s pull request to accept it, or comment `send back NA-7: your reason` on it to return it.',
  );
});

test('an epic with nothing waiting says nothing there, and the line goes when its stories are taken up again', () => {
  board('move', 'NA-7', 'In Progress', '--role', 'QA', '--comment', 'The path floods.');

  expect(underEpic(2)).toBe('');
  expect(underEpic(1)).toContain('**Waiting for you: NA-3 and NA-4.**');
});
