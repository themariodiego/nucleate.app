// What the acceptance step knows without touching anything: which epic a branch belongs to, what a
// comment asks for, where the board's change is written, and what the product owner is told. The
// step itself is scripts/acceptance.mjs.

/**
 * The number of the epic a branch belongs to: `epic/1-foundations` is Epic 1's. A story's branch,
 * a chore's and the main branch are no epic's.
 * @param {string} branch
 */
export function epicOf(branch) {
  const [, number] = /^epic\/(\d+)-/.exec(branch) ?? [];
  return number === undefined ? undefined : Number(number);
}

/**
 * The one branch of an epic: its number and its title in small letters and dashes, as the heading
 * of the epic links in docs/epics/. A merge accepts from this branch alone: `epic/1-anything-else`
 * is not Epic 1's branch, whoever made it.
 * @param {{ number: number, title: string }} epic the epic as the board has it
 */
export const branchOf = ({ number, title }) =>
  `epic/${number}-${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`;

/**
 * Whether a comment starts as the command that returns a story does. One that does and is not the
 * command whole is a slip of its writer's, who must be told that nothing went back.
 * @param {string} comment
 */
export const startsAsSendBack = (comment) => /^\s*send back\b/i.test(comment);

/**
 * What a comment asks for, if it is the command that returns a story: `send back NA-17: the reason`.
 * The reason is everything after the colon, over as many lines as it takes. It becomes the
 * builder's to-do list, so a command without one is no command.
 * @param {string} comment
 */
export function sentBack(comment) {
  const [, key = '', reason = ''] =
    /^\s*send back\s+([a-z]+-\d+)\s*:([\s\S]*)$/i.exec(comment) ?? [];
  return reason.trim() ? { key: key.toUpperCase(), reason: reason.trim() } : undefined;
}

/**
 * The branch that holds the board's change after an epic's pull request is merged. The main branch
 * takes nothing but a pull request that a person opens, so the change waits on a branch of its
 * own: one for the acceptance of an epic, one for a story returned afterwards. Neither name starts
 * with `epic/`, so nothing deploys from them and no merge of theirs accepts anything.
 * @param {{ epic: number } | { key: string }} change
 */
export const followUpOf = (change) =>
  'epic' in change ? `accept/epic-${change.epic}` : `return/${change.key.toLowerCase()}`;

/** @param {string[]} keys `NA-3`, `NA-3 and NA-4`, `NA-3, NA-4 and NA-5` */
const listed = (keys) => new Intl.ListFormat('en-GB', { type: 'conjunction' }).format(keys);

/**
 * What was done, in one line that names the branch it was written to. On GitHub the line is also a
 * note on the job, which is how story 1.5's test tells a run that wrote from one with nothing to do.
 * @param {{ epic: number, keys: string[] } | { key: string }} change
 * @param {string} by @param {string} branch
 */
export const wroteLine = (change, by, branch) =>
  'epic' in change
    ? `Epic ${change.epic}: ${listed(change.keys)} ${change.keys.length === 1 ? 'is' : 'are'} Done under the name of ${by}, on the branch ${branch}.`
    : `${change.key} is back In Progress, as ${by} asked, on the branch ${branch}.`;

/**
 * A line that `wroteLine` made, read back: the branch it wrote to, the name it wrote under, and
 * the line as anyone may see it. The name is a person's login on GitHub, which no video and no
 * published page shows: there the line says who it was by what they did. Nothing for any other
 * line, and nothing for one that names nobody.
 * @param {string} line
 * @returns {{ branch: string, by: string, unnamed: string } | undefined}
 */
export function wroteIn(line) {
  const [, done, merged, back, commented, branch] =
    /^(?:(.+ Done under the name of )(\S+)|(.+ is back In Progress, as )(\S+) asked), on the branch (\S+)\.$/.exec(
      line,
    ) ?? [];
  if (branch === undefined) return undefined;
  if (done !== undefined && merged !== undefined) {
    const unnamed = `${done}the person who merged, on the branch ${branch}.`;
    return { branch, by: merged, unnamed };
  }
  if (back === undefined || commented === undefined) return undefined;
  const unnamed = `${back}the person who commented asked, on the branch ${branch}.`;
  return { branch, by: commented, unnamed };
}

/**
 * The address that opens GitHub's "Open a pull request" page for a branch, with its title and
 * text filled in: one press on "Create pull request" is left to do.
 * @param {{ repository: string, into: string, from: string, title: string, body: string }} pullRequest
 *   `repository` is the repository's address on GitHub
 */
export function openingLink({ repository, into, from, title, body }) {
  const filled = new URLSearchParams({ quick_pull: '1', title, body });
  return `${repository}/compare/${into}...${from}?${filled.toString()}`;
}

/**
 * What the product owner is told when the board's change waits on a branch of its own. It is read
 * on a phone, and many stop at the bold first line: so that line says what is left to press, then
 * come the two presses, and only then what was done and why it waits.
 * @param {{ wrote: string, link: string, into: string, on?: string | undefined }} followUp `wrote`
 *   is what was done, as `wroteLine` says it; `on` is the branch of an acceptance that still
 *   waits, when this change was built on top of it
 */
export const followUpWords = ({ wrote, link, into, on }) =>
  [
    `**Two presses are left: the board’s change is not on \`${into}\` yet.**`,
    '',
    `1. [Open its pull request](${link}) and press **Create pull request**.`,
    '2. When its check is green, press **Merge pull request**.',
    '',
    `${wrote} After the second press the board on \`${into}\` says so too: \`${into}\` takes nothing but a pull request that you open.`,
    ...(on
      ? [
          '',
          `It is built on the branch ${on}, which still waits: this one pull request brings both.`,
        ]
      : []),
  ].join('\n');
