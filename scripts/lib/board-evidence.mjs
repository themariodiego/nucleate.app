/**
 * What the board holds of QA's recordings of a story. QA posts a result for each criterion every
 * time it records the story (`node scripts/board.mjs evidence`), before it publishes the videos,
 * and the board keeps every one.
 *
 * @typedef {object} Recorded a story as the board lists it, as far as its recordings go
 * @property {{ body: string, attachments?: { ac: number, result: string }[] }[]} [comments]
 *   every comment on its ticket; one that QA's command wrote carries the result of one criterion
 */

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
