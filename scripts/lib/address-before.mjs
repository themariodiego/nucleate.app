import { setTimeout as pause } from 'node:timers/promises';
import { saysNucleateApp } from './dev-server.mjs';

// The deploy's look at the address the preview had before (answer A25). The preview moved, and
// its old address is kept for the pilot's real members: nothing with demo data may answer there.
// Whether a deploy takes an address from the Worker when the address leaves the Worker's
// configuration is not something Cloudflare's documentation promises in so many words
// (docs/PREVIEW.md, section 1). So each deploy asks that address itself, from outside, as it asks
// the preview's own: and fails while the preview is still found there.
//
// It asks as a stranger does and hands that address nothing: no code, no token, no cookie. And it
// asks that address alone: where it sends a browser on to is another address's business.
//
// The look has an end. It is removed, with `previewBefore` in published.mjs, in the change of
// Epic 12 that puts production at that address: from then on what stands there is production's,
// and no deploy of the preview has anything to ask of it.

/** How long the address is asked after a deploy, how long between two looks, and how long one answer may take. */
const patience = 60_000;
const between = 5000;
const slowest = 10_000;

/**
 * What stands at an address, with what was found there in words: `nothing`, where no answer came
 * at all; `the preview`; or `something else`.
 *
 * The preview is this app with a demo door. Every build but one for the local app or the preview
 * is made without the demo routes (scripts/lib/build-switches.mjs), and answers 404 at the door's
 * address: only that says there is no door. A door that is shut, one that is open and one that
 * does not answer are all taken for the preview's.
 * @param {typeof fetch} fetchIt @param {string} origin
 * @returns {Promise<{ stands: 'nothing' | 'the preview' | 'something else', found: string }>}
 */
async function standsAt(fetchIt, origin) {
  /** @param {string} path what is asked of that address, and of no address it names in its answer */
  const ask = (path) =>
    fetchIt(`${origin}${path}`, { redirect: 'manual', signal: AbortSignal.timeout(slowest) }).catch(
      () => undefined,
    );
  const health = await ask('/api/health');
  if (!health) return { stands: 'nothing', found: 'nothing answered there' };
  if (!(await saysNucleateApp(health))) {
    return {
      stands: 'something else',
      found: `what answers there is not this app (GET /api/health answered ${health.status}, and not as nucleate.app)`,
    };
  }
  const asked = 'GET /api/demo/people';
  const door = await ask('/api/demo/people');
  if (door?.status === 404) {
    return {
      stands: 'something else',
      found: `the app that answers there has no demo door (${asked} answered 404)`,
    };
  }
  const found = door
    ? `${asked} answered ${door.status} there, not 404`
    : `the app answers there, and ${asked} did not answer`;
  return { stands: 'the preview', found };
}

/**
 * Looks at the address the preview had before, once the new version is deployed. Answers with the
 * line that says what stands there now, or throws when the preview is still found there a minute
 * later, with what a person then does in the Cloudflare dashboard. The address may go on
 * answering for some seconds after a deploy took it from the Worker, so the look is made again
 * every five seconds until then.
 *
 * No answer at all is not believed alone: one request that failed says nothing of what stands
 * there. The look is made again, and only two silences running are taken for an address where
 * nothing answers. A silence when the minute is over still gets its second look.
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
  /** @param {string} found */
  const left = (found) =>
    `The address the preview had before, ${host}, is not the preview’s any more: ${found}.`;
  const until = now() + patience;
  for (let silences = 0; ;) {
    const { stands, found } = await standsAt(fetchIt, before);
    silences = stands === 'nothing' ? silences + 1 : 0;
    if (stands === 'something else') return left(found);
    if (silences === 2) return left(`${found}, asked twice`);
    if (stands === 'the preview' && now() >= until) {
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
