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

/**
 * Makes a folder outside any checkout with the project's scripts and the demo board in it, and
 * answers with where. A test changes this board with the board's own commands, as it could never
 * change the real one: only a person accepts or returns a story.
 */
export function copyWithDemoBoard() {
  const copy = mkdtempSync(join(tmpdir(), 'nucleate-board-'));
  cpSync(fileURLToPath(new URL('..', import.meta.url)), join(copy, 'scripts'), { recursive: true });
  mkdirSync(join(copy, 'docs/tracker'), { recursive: true });
  writeFileSync(join(copy, 'docs/tracker/board.json'), JSON.stringify(demoBoard));
  return copy;
}
