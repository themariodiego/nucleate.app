// What GitHub runs when the product owner accepts or returns work (.github/workflows/acceptance.yml).
// Merging an epic's pull request moves every story of that epic that waits for acceptance to Done,
// under the name of the person who merged. A comment `send back NA-<number>: <reason>` on the pull
// request returns that story to In Progress, with the reason as its to-do list.
//
// Only a person accepts or returns a story. This script acts for one, and so only where a person's
// own act started it: on GitHub. Anywhere else it changes a copy of the board that a test made,
// which is no checkout, and refuses the board of a checkout.
//
// It is told what happened through the environment, never through the text of a command, because a
// comment is whatever somebody typed: ACCEPTANCE_EVENT (`merge` or `comment`), ACCEPTANCE_BRANCH
// (the branch of the pull request), ACCEPTANCE_BY (who merged or commented), ACCEPTANCE_COMMENT.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { epicOf, sentBack } from './lib/acceptance.mjs';

const {
  ACCEPTANCE_EVENT: event,
  ACCEPTANCE_BRANCH: branch = '',
  ACCEPTANCE_BY: by,
  ACCEPTANCE_COMMENT: comment = '',
} = process.env;

/** @param {string} words @returns {never} */
function stop(words) {
  process.stderr.write(`${words}\n`);
  process.exit(1);
}
/** @param {string} words @returns {never} */
function nothingToDo(words) {
  process.stdout.write(`${words} Nothing changed.\n`);
  process.exit(0);
}

if (existsSync(new URL('../.git', import.meta.url)) && process.env.GITHUB_ACTIONS !== 'true') {
  stop('Only a person accepts or returns a story: on GitHub, by merging or commenting.');
}
if (!by) stop('ACCEPTANCE_BY must name the person who merged or commented.');
const epic = epicOf(branch);
if (epic === undefined) nothingToDo(`"${branch}" is not the branch of an epic.`);

/** Runs the board's own command, the one way the board changes, and answers with what it printed. */
const board = (/** @type {string[]} */ ...args) =>
  execFileSync('node', [fileURLToPath(new URL('board.mjs', import.meta.url)), ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
/** @type {unknown} */
const listed = JSON.parse(board('list', '--epic', String(epic), '--json'));
const stories = /** @type {{ key: string, status: string }[]} */ (listed);

if (event === 'merge') {
  const waiting = stories.filter(({ status }) => status === 'In Acceptance');
  if (waiting.length === 0) nothingToDo(`No story of Epic ${epic} waits for acceptance.`);
  for (const { key } of waiting) {
    const accepted = `Accepted with the merge of Epic ${epic}.`;
    process.stdout.write(board('accept', key, '--author', by, '--comment', accepted));
  }
} else if (event === 'comment') {
  const asked = sentBack(comment);
  if (!asked) nothingToDo('The comment is not `send back NA-<number>: <reason>`.');
  if (!stories.some(({ key }) => key === asked.key)) {
    stop(`${asked.key} is not a story of Epic ${epic}, whose pull request the comment is on.`);
  }
  // A reason that starts with two dashes would be read as an option of the board's command.
  if (asked.reason.startsWith('--')) stop('A reason cannot start with two dashes.');
  try {
    process.stdout.write(board('send-back', asked.key, '--author', by, '--comment', asked.reason));
  } catch {
    // The board has said why on its own: a story that is not waiting for acceptance cannot be returned.
    process.exit(1);
  }
} else {
  stop(`ACCEPTANCE_EVENT must be "merge" or "comment", not ${JSON.stringify(event)}.`);
}
