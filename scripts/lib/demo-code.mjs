import { randomBytes } from 'node:crypto';

// The demo door's code (answer A18, docs/PREVIEW.md, section 1). On the preview nobody goes in as
// a demo person without it. It lives in one place: the preview Worker's plain variable, which the
// product owner reads in the Cloudflare dashboard. A secret could not be read there. It is in no
// file of the repository or of a build, and a deploy neither prints it nor writes it down.

/** The Worker's variable that holds the code: apps/worker/src/demo/door-code.ts reads it. */
export const demoCodeName = 'DEMO_CODE';
/** As the Worker has it: a code shorter than this opens nothing, so a deploy does not keep one. */
const shortestCode = 12;
/** Thirty-two digits and letters, without the letters that are taken for a digit or for each other: i, l, o, u. */
const symbols = '0123456789abcdefghjkmnpqrstvwxyz';

/** A new code: twelve random symbols, five bits each, in three groups that a person can type. */
export function newDemoCode() {
  const twelve = Array.from(randomBytes(12), (byte) => symbols[byte % symbols.length]).join('');
  return twelve.replace(/(.{4})(?=.)/g, '$1-');
}

/**
 * The code the preview has now, read from what Cloudflare answers about the Worker's settings: the
 * text of its plain variable. None where there is no such variable or it is too short to open anything.
 * @param {unknown} settings the result of `GET /accounts/<account>/workers/scripts/<name>/settings`
 * @returns {string | undefined}
 */
export function keptDemoCode(settings) {
  const { bindings } = /** @type {{ bindings?: unknown }} */ (settings ?? {});
  const variables = /** @type {({ name?: unknown, type?: unknown, text?: unknown } | null)[]} */ (
    Array.isArray(bindings) ? bindings : []
  );
  const kept = variables.find((b) => b?.name === demoCodeName && b.type === 'plain_text')?.text;
  return typeof kept === 'string' && kept.length >= shortestCode ? kept : undefined;
}

/**
 * The code a deploy hands the preview, and what the deploy says of it. The code the preview has is
 * kept, so that a device types it once and not after every deploy. Where it has none, and where
 * its settings cannot be read, a new one is made: whatever goes wrong, the door is not left open.
 * @param {() => Promise<unknown>} readSettings asks Cloudflare for the preview Worker's settings
 */
export async function codeForTheDoor(readSettings) {
  const read = await readSettings().then(
    (settings) => ({ kept: keptDemoCode(settings), why: 'the preview had none.' }),
    (/** @type {unknown} */ error) => ({
      kept: undefined,
      why: error instanceof Error ? error.message : String(error),
    }),
  );
  if (read.kept) return { code: read.kept, said: 'The demo door keeps its code.' };
  return { code: newDemoCode(), said: `The demo door has a new code: ${read.why}` };
}

/**
 * What a command said, with each value that must not be read replaced by its name in brackets.
 * @param {string} said @param {Record<string, string>} values each value under the name to show for it
 */
export const withoutValues = (said, values) =>
  Object.entries(values).reduce((text, [name, value]) => text.replaceAll(value, `[${name}]`), said);
