// What GitHub runs when the product owner accepts or returns work (.github/workflows/acceptance.yml).
//
// Merging an epic's pull request moves every story of that epic that waits for acceptance to Done,
// under the name of the person who merged. A comment `send back NA-<number>: <reason>` on the pull
// request returns that story to In Progress, with the reason as its to-do list.
//
// Where the board's change is written depends on where the board's truth is:
// - While the epic's pull request is open, it is the epic's own branch. A return is pushed there.
// - Once it is merged, it is the main branch, which takes nothing but a pull request that a person
//   opens (answers A10 and A11). So the change is written to a branch of its own, `accept/epic-1`
//   or `return/na-14`: the newest main branch and one commit that holds the board alone. This step
//   opens no pull request and merges nothing. It says where the branch is, with the link that
//   opens its pull request, and the product owner does the rest.
//
// Each try starts from what GitHub holds at that moment, so a push that is refused because
// something else arrived first is simply tried again on the newest. A branch of its own that still
// waits, built on the main branch as it is now, is gone on with and never rewritten under an open
// pull request. One that the main branch has left behind is built anew.
//
// Only a person accepts or returns a story. This script acts for one, and so only where a person's
// own act started it: on GitHub. Anywhere else it works only in a checkout whose `origin` is a
// folder of the same machine, which is what a test and the rehearsal make (scripts/lib/demo-board.mjs).
//
// It is told what happened through the environment, never through the text of a command, because a
// comment is whatever somebody typed:
//   ACCEPTANCE_EVENT    `merge` or `comment`
//   ACCEPTANCE_BRANCH   the branch of the pull request
//   ACCEPTANCE_STATE    the pull request: `open`, `merged` or `closed`
//   ACCEPTANCE_OWN      `true` when that branch is in this repository
//   ACCEPTANCE_BY       who merged or commented
//   ACCEPTANCE_COMMENT  the comment
//   ACCEPTANCE_MAIN     the main branch's name
//   ACCEPTANCE_AT       the repository's address on GitHub, for the link
//   ACCEPTANCE_REPORT   a file to write what the pull request is told
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import {
  branchOf,
  epicOf,
  followUpOf,
  followUpWords,
  openingLink,
  sentBack,
  startsAsSendBack,
  wroteLine,
} from './lib/acceptance.mjs';

const {
  ACCEPTANCE_EVENT: event,
  ACCEPTANCE_BRANCH: branch = '',
  ACCEPTANCE_STATE: state,
  ACCEPTANCE_BY: by,
  ACCEPTANCE_COMMENT: comment = '',
  ACCEPTANCE_MAIN: main = 'main',
  ACCEPTANCE_AT: repository = '',
  ACCEPTANCE_REPORT: report,
} = process.env;
const onGitHub = process.env.GITHUB_ACTIONS === 'true';
const checkout = fileURLToPath(new URL('..', import.meta.url));

/** @param {string} words @returns {never} */
function stop(words) {
  process.stderr.write(`${onGitHub ? '::error title=Acceptance::' : ''}${words}\n`);
  process.exit(1);
}
/**
 * Says what was done, or that nothing was: in the step's output, in the run's summary, and in the
 * file that the next step posts on the pull request.
 * @param {string} words
 */
function tell(words) {
  process.stdout.write(`${words}\n`);
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${words}\n`);
  if (report) writeFileSync(report, words);
}
/** @param {string} words @returns {never} */
function nothingToDo(words) {
  tell(`${words} Nothing changed.`);
  process.exit(0);
}

/** Runs git in this checkout, and answers with how it ended and what it said. @param {string[]} args */
const tried = (...args) => spawnSync('git', args, { cwd: checkout, encoding: 'utf8' });
/** Runs git in this checkout, and answers with what it printed. It must not fail. @param {string[]} args */
function git(...args) {
  const ran = tried(...args);
  if (ran.status !== 0) stop(`git ${args[0] ?? ''} failed.\n${ran.stderr}`);
  return ran.stdout.trim();
}
/** @param {string} text @returns {unknown} */
const readJson = (text) => JSON.parse(text);
/** Runs the board's own command, the one way the board changes, and answers with what it printed. */
const board = (/** @type {string[]} */ ...args) =>
  execFileSync('node', ['scripts/board.mjs', ...args], {
    cwd: checkout,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });

const origin = tried('remote', 'get-url', 'origin').stdout.trim();
const standIn = origin.startsWith('/') || origin.startsWith('file:');
if (!onGitHub && !standIn) {
  stop('Only a person accepts or returns a story: on GitHub, by merging or commenting.');
}
if (!by) stop('ACCEPTANCE_BY must name the person who merged or commented.');
if (event !== 'merge' && event !== 'comment') {
  stop(`ACCEPTANCE_EVENT must be "merge" or "comment", not ${JSON.stringify(event)}.`);
}

// What is asked for, before anything is fetched or changed.
const returning = event === 'comment';
if (returning && !startsAsSendBack(comment)) nothingToDo('The comment is no command.');
const asked = returning ? sentBack(comment) : undefined;
if (returning && !asked) {
  stop(
    'The comment starts with “send back” and is not `send back NA-<number>: <reason>`. No story was returned.',
  );
}
// A reason that starts with two dashes would be read as an option of the board's command.
if (asked?.reason.startsWith('--')) stop('A reason cannot start with two dashes.');
const epic = epicOf(branch);
if (epic === undefined) {
  if (!returning) nothingToDo(`"${branch}" is not the branch of an epic.`);
  stop(
    `A story is returned with a comment on the pull request of its epic. This one is from "${branch}", which is not the branch of an epic. No story was returned.`,
  );
}
if (process.env.ACCEPTANCE_OWN !== 'true') {
  stop(`The pull request’s branch "${branch}" is not in this repository. Nothing changed.`);
}
if (state === 'closed') {
  stop('The pull request was closed without being merged. Nothing is accepted or returned there.');
}
if (state !== 'merged' && !(returning && state === 'open')) {
  stop(`ACCEPTANCE_STATE must say the pull request is merged${returning ? ' or open' : ''}.`);
}

// Where the board's truth is, and where its change is written.
const afterTheMerge = state === 'merged';
const from = afterTheMerge ? main : branch;
const to = afterTheMerge ? followUpOf(asked ? { key: asked.key } : { epic }) : branch;

/**
 * What GitHub holds of a branch (`held`), and the same again as `waits` if it waits there: built
 * on the main branch as it is now, and not merged into it.
 * @param {string} name @param {string} newest the newest commit of the main branch
 * @returns {{ held?: string, waits?: string }}
 */
const waitingOn = (name, newest) => {
  const [held] = git('ls-remote', 'origin', `refs/heads/${name}`).split(/\s/);
  if (!held) return {};
  git('fetch', '--quiet', 'origin', `refs/heads/${name}`);
  const builtOnNewest = tried('merge-base', '--is-ancestor', newest, held).status === 0;
  return held !== newest && builtOnNewest ? { held, waits: held } : { held };
};

/**
 * Brings the checkout to where the change starts, and answers with what GitHub holds of the branch
 * that is written to. Before the merge, the start is the newest of the epic's branch. After it,
 * the newest of the main branch, or what already waits on exactly that: the branch of this change
 * itself, or, for a story that is returned, the acceptance of its epic, so that merging the return
 * brings both and neither is left to conflict with the other (`on`).
 */
const start = () => {
  git('fetch', '--quiet', 'origin', `refs/heads/${from}`);
  const newest = git('rev-parse', 'FETCH_HEAD');
  if (!afterTheMerge) {
    git('checkout', '--quiet', '--force', '--detach', newest);
    return { held: newest, waiting: false, on: undefined };
  }
  const own = waitingOn(to, newest);
  const acceptance = followUpOf({ epic });
  const before = asked && !own.waits ? waitingOn(acceptance, newest).waits : undefined;
  git('checkout', '--quiet', '--force', '--detach', own.waits ?? before ?? newest);
  return { held: own.held, waiting: Boolean(own.waits), on: before ? acceptance : undefined };
};

/** Changes the board in the checkout, with the board's own commands. Answers with what changed. */
const act = () => {
  const { items } = /** @type {{ items: { type: string, number: number, title: string }[] }} */ (
    readJson(readFileSync(`${checkout}/docs/tracker/board.json`, 'utf8'))
  );
  const ofBoard = items.find(({ type, number }) => type === 'Epic' && number === epic);
  if (!ofBoard) stop(`The board has no Epic ${epic}. Nothing changed.`);
  // A merge accepts, and a comment returns, from the one branch of the epic alone.
  if (branch !== branchOf(ofBoard)) {
    stop(
      `"${branch}" is not the branch of Epic ${epic}, which is "${branchOf(ofBoard)}". Nothing changed.`,
    );
  }
  const stories = /** @type {{ key: string, status: string }[]} */ (
    readJson(board('list', '--epic', String(epic), '--json'))
  );
  if (!asked) {
    const keys = stories.filter(({ status }) => status === 'In Acceptance').map(({ key }) => key);
    const accepted = `Accepted with the merge of Epic ${epic}.`;
    for (const key of keys) board('accept', key, '--author', by, '--comment', accepted);
    return keys;
  }
  if (!stories.some(({ key }) => key === asked.key)) {
    stop(`${asked.key} is not a story of Epic ${epic}, whose pull request the comment is on.`);
  }
  try {
    board('send-back', asked.key, '--author', by, '--comment', asked.reason);
  } catch {
    // The board has said why on its own: a story that is not waiting for acceptance cannot be returned.
    process.exit(1);
  }
  return [asked.key];
};

/** The address that opens the pull request of a branch of its own, with its title and text filled in. */
const link = () =>
  openingLink({
    repository,
    into: main,
    from: to,
    title: asked ? `Return ${asked.key}` : `Accept the stories of Epic ${epic}`,
    body: asked
      ? `The board’s change: ${asked.key} is back In Progress, with the reason as its to-do list.`
      : `The board’s change after the merge of Epic ${epic}: its stories that waited for acceptance are Done.`,
  });

for (let attempt = 1; ; attempt += 1) {
  const { held, waiting, on } = start();
  const keys = act();
  git('add', 'docs/tracker');
  if (tried('diff', '--cached', '--quiet').status === 0) {
    if (!waiting) nothingToDo(`No story of Epic ${epic} waits for acceptance.`);
    nothingToDo(
      `The board’s change already waits on the branch ${to}: [open its pull request](${link()}), or merge the one that is open.`,
    );
  }
  const wrote = wroteLine(asked ? { key: asked.key } : { epic, keys }, by, to);
  const message = asked
    ? `Return ${asked.key}, as ${by} asked`
    : `Accept the stories of Epic ${epic}`;
  const signed = ['-c', `user.name=${by}`, '-c', `user.email=${by}@users.noreply.github.com`];
  git(...signed, 'commit', '--quiet', '-m', message);
  // A branch of its own is replaced only if it is still what was seen, or made only if it is still not there.
  const lease = afterTheMerge ? [`--force-with-lease=refs/heads/${to}:${held ?? ''}`] : [];
  const pushed = tried('push', '--quiet', ...lease, 'origin', `HEAD:refs/heads/${to}`);
  if (pushed.status === 0) {
    if (onGitHub) process.stdout.write(`::notice title=Acceptance::${wrote}\n`);
    tell(
      afterTheMerge
        ? followUpWords({ wrote, link: link(), into: main, on })
        : `**${wrote}** Its reason is the last comment on its ticket: the builder’s to-do list.`,
    );
    break;
  }
  if (attempt === 3) {
    stop(
      `GitHub did not take the board’s change in three tries. Nothing changed.\n${pushed.stderr}`,
    );
  }
  // Something else reached the branch first. The next try starts from what is there now.
  await pause(attempt * 2000);
}
