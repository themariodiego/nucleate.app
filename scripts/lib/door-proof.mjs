import { setTimeout as pause } from 'node:timers/promises';
import { resetWhenTheNewVersionAnswers } from './preview-reset.mjs';

// The deploy's own look through the demo door (question Q45). On the preview nobody goes in as a
// demo person without the door's code, and the code is in the Cloudflare dashboard and nowhere
// else: so no test and no recording can show what is behind the door there. The deploy command
// holds the code while it runs. After the reset it goes in with it, as the preview's own page
// would, and the deploy fails unless the preview offers the ten demo people and nobody else, signs
// one of them in as a lead of Alpha, and has no door for a name that is not in the demo data.
//
// It signs out again. What stays of it on the preview is one row among the browsers that typed the
// code: a hash of a proof that was held in this command's memory alone, and is gone with it.

/** How the line begins that the deploy leaves on GitHub when the door opened: story 1.5's first criterion reads it there. */
export const doorOpened = 'The demo door opened with its code';

/** Whether a line a step left is the deploy's own word that the door opened. @param {string} line */
export const doorOpenedIn = (line) => line.startsWith(`${doorOpened}: `);

/**
 * What a test asks of the deploy step on GitHub beyond its success (`stepOnGitHub` in outside.mjs):
 * that line, on a run of an epic branch, which is the only kind of branch the preview is deployed from.
 */
export const doorOpenedByTheDeploy = {
  from: 'epic/',
  says: doorOpenedIn,
  of: 'that it went in through the demo door with the code',
};

/** A demo person's name: one word and the family name of the chapter's demo people. */
const demoName = /^\p{L}+ (Example|Sample)$/u;

/**
 * Goes in through the preview's demo door with its code and comes out again. Answers with the line
 * that says what was found, or throws what was not as it should be. Neither holds the code: it is
 * sent to the door's own route alone, in the body of the request.
 *
 * It asks first as a stranger does, and must be told nobody's name: a door that is open to
 * everybody would show the people to the code as well. The version before may answer for some
 * seconds after a deploy, so these first two requests are made again, six times at most.
 * @param {typeof fetch} fetchIt @param {string} origin the preview's address @param {string} code
 * @param {() => Promise<unknown>} [wait] waits before the first requests are made again
 */
export async function proveTheDoorOpens(fetchIt, origin, code, wait = () => pause(5000)) {
  /**
   * Asks as a page of the preview itself asks: with its origin, and a cookie where it has one.
   * @param {string} method @param {string} path @param {{ cookie?: string, body?: unknown }} [sent]
   */
  const ask = async (method, path, { cookie, body } = {}) => {
    const answer = await fetchIt(`${origin}${path}`, {
      method,
      headers: { Origin: origin, ...(cookie && { Cookie: cookie }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const [handed = ''] = answer.headers.getSetCookie();
    /** @type {unknown} */
    const said = await answer.json().catch(() => undefined);
    return { status: answer.status, cookie: handed.split(';')[0] ?? '', said };
  };

  let stranger = await ask('GET', '/api/demo/people');
  /** @type {Awaited<ReturnType<typeof ask>> | undefined} */
  let typed;
  for (let asked = 1; ; asked += 1) {
    if (stranger.status === 401) typed = await ask('POST', '/api/demo/code', { body: code });
    if (typed?.status === 204 || asked === 6) break;
    await wait();
    stranger = await ask('GET', '/api/demo/people');
  }
  /** @param {number} status what a browser that has not typed the code was answered */
  const named = (status) =>
    new Error(
      `The preview names its demo people to a browser that has not typed the code: GET /api/demo/people answered ${status}, not 401.`,
    );
  if (!typed) throw named(stranger.status);
  if (typed.status !== 204 || !typed.cookie) {
    const how = typed.status === 204 ? '204 without a proof' : `${typed.status}, not 204`;
    throw new Error(
      `The preview did not take the code this deploy handed it: POST /api/demo/code answered ${how}.`,
    );
  }
  const proof = typed.cookie;

  const listed = await ask('GET', '/api/demo/people', { cookie: proof });
  const chapters = /** @type {{ people?: { name: string }[] }[]} */ (
    Array.isArray(listed.said) ? listed.said : []
  );
  const people = chapters.flatMap(({ people: offered = [] }) => offered.map(({ name }) => name));
  const others = people.filter((name) => !demoName.test(name));
  if (people.length !== 10 || others.length > 0) {
    throw new Error(
      `The preview offers ${people.length} people, not the ten of the demo data, or one who is not of it: ${others.join(', ') || 'none by name'}.`,
    );
  }

  const door = await ask('POST', '/api/demo/session/alpha.lead', { cookie: proof });
  if (door.status !== 204 || !door.cookie) {
    throw new Error(`The preview’s door answered ${door.status}, not 204, for alpha.lead.`);
  }
  const session = door.cookie;
  try {
    const me = await ask('GET', '/api/c/alpha/me', { cookie: session });
    const { chapter, member } =
      /** @type {{ chapter?: { name: string }, member?: { role: string } }} */ (me.said ?? {});
    if (chapter?.name !== 'Alpha' || member?.role !== 'lead') {
      const found = member ? `a ${member.role} of ${chapter?.name}` : `status ${me.status}`;
      throw new Error(`Signed in as alpha.lead, the preview says ${found}, not a lead of Alpha.`);
    }
    const other = await ask('POST', '/api/demo/session/somebody.real', { cookie: proof });
    if (other.status !== 404) {
      // Should the door have signed that name in, its session is not left behind either.
      if (other.cookie) await ask('DELETE', '/api/session', { cookie: other.cookie });
      throw new Error(
        `The preview’s door answered ${other.status}, not 404, for somebody.real, who is not in the demo data.`,
      );
    }
  } finally {
    await ask('DELETE', '/api/session', { cookie: session });
  }
  const after = await ask('GET', '/api/session', { cookie: session });
  if (after.status !== 401) {
    throw new Error(
      `The deploy signed out of the preview and its session still answers: GET /api/session answered ${after.status}, not 401.`,
    );
  }
  // Asked once more as a stranger: the newest version's answer is the last word, whatever the
  // version before said while the first requests were made again.
  const atLast = await ask('GET', '/api/demo/people');
  if (atLast.status !== 401) throw named(atLast.status);
  return `${doorOpened}: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again, and 404 for a name that is not in the demo data.`;
}

/**
 * What a deploy does once the new version is sent and the preview answers: it loads the demo data
 * afresh, goes in through the door, and says what it found. With a new code the reset is asked to
 * forget what the Claude connector kept: the new version does that as it first answers, so nothing
 * approved while the version before still stood outlives it. On GitHub a new code is a warning on
 * the run's page, because every device and the connector start again, and the door's line is a
 * note on the job, which is where a test reads it. A look that fails throws, and leaves no line.
 * @param {object} deploy
 * @param {typeof fetch} deploy.fetch @param {(words: string) => void} deploy.say
 * @param {string} deploy.origin the preview's address @param {string} deploy.seedToken
 * @param {{ code: string, fresh: boolean, said: string }} deploy.door the code, as `codeForTheDoor` chose it
 * @param {boolean} deploy.onGitHub @param {() => Promise<unknown>} [deploy.wait] waits between two tries
 */
export async function resetAndLook({
  fetch: fetchIt,
  say,
  origin,
  seedToken,
  door,
  onGitHub,
  wait,
}) {
  say('Loading the demo data afresh');
  const reset = `${origin}/api/demo/reset${door.fresh ? '?connector=forget' : ''}`;
  const headers = { Authorization: `Bearer ${seedToken}` };
  // The version before may still answer for some seconds, and refuses this deploy's token.
  await resetWhenTheNewVersionAnswers({
    reset: async () => (await fetchIt(reset, { method: 'POST', headers })).status,
    ...(wait && { wait }),
  });
  if (door.fresh) {
    const again = `${door.said} Every device types the new code once, and the Claude connector is added again: what it kept was forgotten.`;
    say(onGitHub ? `::warning title=The demo door has a new code::${again}` : again);
  }
  say('Going in through the demo door with its code');
  const opened = await proveTheDoorOpens(fetchIt, origin, door.code, wait);
  say(onGitHub ? `::notice title=The demo door::${opened}` : opened);
}
