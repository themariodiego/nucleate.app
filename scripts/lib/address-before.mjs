import { setTimeout as pause } from 'node:timers/promises';
import { appAnswers } from './dev-server.mjs';

// The deploy's look at the address the preview had before (answer A25). The preview moved, and
// its old address is kept for the pilot's real members: nothing with demo data may answer there.
// Whether a deploy takes an address from the Worker when the address leaves the Worker's
// configuration is not something Cloudflare's documentation promises in so many words
// (docs/PREVIEW.md, section 1). So each deploy asks that address itself, from outside, as it asks
// the preview's own: and fails while the preview is still found there.
//
// It asks as a stranger does and hands that address nothing: no code, no token, no cookie. What
// stands there later is somebody else's.

/** How long the address is asked after a deploy, how long between two looks, and how long one answer may take. */
const patience = 60_000;
const between = 5000;
const slowest = 10_000;

/**
 * What stands at an address: the preview, or not, with what was found there in words.
 *
 * The preview is this app with a demo door. Every build but one for the local app or the preview
 * is made without the demo routes (scripts/lib/build-switches.mjs), and answers 404 at the door's
 * address: only that says there is no door. A door that is shut, one that is open and one that
 * does not answer are all taken for the preview's.
 * @param {typeof fetch} fetchIt @param {string} origin
 */
async function standsAt(fetchIt, origin) {
  if (!(await appAnswers(origin, { fetch: fetchIt, within: slowest }))) {
    return { preview: false, found: 'nothing answers there as nucleate.app' };
  }
  const door = 'GET /api/demo/people';
  const status = await fetchIt(`${origin}/api/demo/people`, {
    signal: AbortSignal.timeout(slowest),
  }).then(
    (answer) => answer.status,
    () => undefined,
  );
  if (status === 404) {
    return {
      preview: false,
      found: `the app that answers there has no demo door (${door} answered 404)`,
    };
  }
  const found =
    status === undefined
      ? `the app answers there, and ${door} did not answer`
      : `${door} answered ${status} there, not 404`;
  return { preview: true, found };
}

/**
 * Looks at the address the preview had before, once the new version is deployed. Answers with the
 * line that says what stands there now, or throws when the preview is still found there a minute
 * later, with what a person then does in the Cloudflare dashboard. The address may go on
 * answering for some seconds after a deploy took it from the Worker, so the look is made again
 * every five seconds until then.
 * @param {object} look
 * @param {typeof fetch} look.fetch @param {string} look.before the address the preview had before
 * @param {string} look.worker the preview Worker's name, for the words to a person
 * @param {() => Promise<unknown>} [look.wait] waits before the next look
 * @param {() => number} [look.now] the time, in milliseconds
 */
export async function previewHasLeft({
  fetch: fetchIt,
  before,
  worker,
  wait = () => pause(between),
  now = Date.now,
}) {
  const { host } = new URL(before);
  const until = now() + patience;
  for (;;) {
    const { preview, found } = await standsAt(fetchIt, before);
    if (!preview) {
      return `The address the preview had before, ${host}, is not the preview’s any more: ${found}.`;
    }
    if (now() >= until) {
      throw new Error(
        `The preview still answers at ${host}, the address it had before, a minute after the deploy: ${found}. ` +
          'The deploy did not take that address from the Worker, and it is kept for real members. ' +
          `In the Cloudflare dashboard: Workers & Pages, the Worker ${worker}, Settings, ` +
          `Domains & Routes, and remove ${host} there. Then start the deploy again. ` +
          'docs/PREVIEW.md, section 1, has the steps.',
      );
    }
    await wait();
  }
}
