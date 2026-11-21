/**
 * What the board holds of QA's recordings of a story. QA posts a result for each criterion every
 * time it records the story (`node scripts/board.mjs evidence`), before it publishes the videos,
 * and the board keeps every one.
 *
 * @typedef {object} Recorded a story as the board lists it, as far as its recordings go
 * @property {{ body: string, attachments?: { ac: number, result: string }[] }[]} [comments]
 *   every comment on its ticket; one that QA's command wrote carries the result of one criterion
 * @property {string} [status] the column it is in
 */

/** The columns of a story QA has finished with: it waits for the product owner, or he has accepted it. */
const finished = ['In Acceptance', 'Done'];

/**
 * The criteria of a story that passed, by their numbers from 1. A criterion counts as its newest
 * recording says: an earlier pass that failed since is no pass, and an earlier fail that was fixed
 * is no fail. It is the rule the board's own page counts by (`render` in scripts/board.mjs, which
 * is the kit's and imports nothing of ours); board-evidence.test.mjs holds the two to one answer.
 * @param {Recorded} story
 */
export function passedOn({ comments = [] }) {
  /** @type {Map<number, string>} */
  const newest = new Map();
  for (const { attachments = [] } of comments) {
    for (const { ac, result } of attachments) newest.set(ac, result);
  }
  return new Set([...newest].filter(([, result]) => result === 'pass').map(([ac]) => ac));
}

/**
 * The criteria a finished story lacks a passed recording of, by their numbers, of its `criteria`
 * in all. QA passes a story on when every criterion has passed, so a finished story lacks none,
 * and one that does is a board that says two things. A story that is not finished lacks nothing
 * here: one that was returned and recorded again is held to what `passedOn` says of each criterion.
 * @param {Recorded} story
 * @param {number} criteria how many acceptance criteria the story has
 */
export function lackingOn(story, criteria) {
  if (!finished.includes(story.status ?? '')) return [];
  const passed = passedOn(story);
  return Array.from({ length: criteria }, (_, at) => at + 1).filter((ac) => !passed.has(ac));
}
