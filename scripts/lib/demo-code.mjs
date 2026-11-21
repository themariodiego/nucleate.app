import { randomBytes } from 'node:crypto';
import { doorCodeSymbols, isDoorCode } from '../../packages/shared/src/door-code.ts';

// The demo door's code (answer A18, docs/PREVIEW.md, section 1). On the preview nobody goes in as
// a demo person without it. It lives in one place: the preview Worker's plain variable, which the
// product owner reads in the Cloudflare dashboard. A secret could not be read there. It is in no
// file of the repository or of a build, and a deploy neither prints it nor writes it down.
//
// Its form is written once, in the shared package: the door takes no other (question Q44).

/** The Worker's variable that holds the code: apps/worker/src/demo/door-code.ts reads it. */
export const demoCodeName = 'DEMO_CODE';

/** A new code: twelve random symbols, five bits each, in three groups that a person can type. */
export function newDemoCode() {
  const twelve = Array.from(
    randomBytes(12),
    (byte) => doorCodeSymbols[byte % doorCodeSymbols.length],
  ).join('');
  return twelve.replace(/(.{4})(?=.)/g, '$1-');
}

/**
 * What the preview's plain variable holds now, read from what Cloudflare answers about the
 * Worker's settings. None where there is no such variable.
 * @param {unknown} settings the result of `GET /accounts/<account>/workers/scripts/<name>/settings`
 * @returns {string | undefined}
 */
function writtenIn(settings) {
  const { bindings } = /** @type {{ bindings?: unknown }} */ (settings ?? {});
  const variables = /** @type {({ name?: unknown, type?: unknown, text?: unknown } | null)[]} */ (
    Array.isArray(bindings) ? bindings : []
  );
  const held = variables.find((b) => b?.name === demoCodeName && b.type === 'plain_text')?.text;
  return typeof held === 'string' ? held : undefined;
}

/**
 * The code a deploy hands the preview, and what the deploy says of it. The code the preview has is
 * kept, so that a device types it once and not after every deploy. A new one is made where the
 * preview has none, where what it has is not a code a deploy makes (somebody wrote it by hand, and
 * the door would take none of it), and where its settings cannot be read: whatever goes wrong, the
 * door is not left open. `fresh` says a new one was made, and `replaced` is what stood there
 * before, which is said nowhere: it is for blanking wherever the preview's settings are printed.
 * @param {() => Promise<unknown>} readSettings asks Cloudflare for the preview Worker's settings
 */
export async function codeForTheDoor(readSettings) {
  const read = await readSettings().then(
    (settings) => ({ written: writtenIn(settings), why: 'the preview had none.' }),
    (/** @type {unknown} */ error) => ({
      written: undefined,
      why: error instanceof Error ? error.message : String(error),
    }),
  );
  if (read.written !== undefined && isDoorCode(read.written)) {
    const said = 'The demo door keeps its code.';
    return { code: read.written, fresh: false, said, replaced: undefined };
  }
  const why =
    read.written === undefined
      ? read.why
      : 'the preview’s was not one a deploy makes, and is replaced.';
  const said = `The demo door has a new code: ${why}`;
  return { code: newDemoCode(), fresh: true, said, replaced: read.written };
}

/**
 * What Wrangler is told to deploy the preview's build: the code as a plain variable on its command
 * line, which is in no file, and whatever else this deploy is told. `pnpm check` tries the same
 * words in a dry run with an example, so that Wrangler taking them, and printing no value, is held
 * before any deploy (scripts/check-builds.mjs).
 * @param {string} code @param {string[]} more
 */
export const deployOfThePreview = (code, ...more) => [
  ...['deploy', '--env', 'preview', '--cwd', '../web'],
  ...['--var', `${demoCodeName}:${code}`, ...more],
];

/**
 * What a command said, with each value that must not be read replaced by its name in brackets:
 * as the value is, and as JSON writes it, which is how Wrangler prints a Worker's settings.
 * @param {string} said @param {Record<string, string | undefined>} values each value under the name to show for it
 */
export const withoutValues = (said, values) =>
  Object.entries(values).reduce((text, [name, value]) => {
    if (!value) return text;
    return text
      .replaceAll(JSON.stringify(value).slice(1, -1), `[${name}]`)
      .replaceAll(value, `[${name}]`);
  }, said);
