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
