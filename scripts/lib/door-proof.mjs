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
 * sent once, to the door's own route, in the body of the request.
 * @param {typeof fetch} fetchIt @param {string} origin the preview's address @param {string} code
 */
export async function proveTheDoorOpens(fetchIt, origin, code) {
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

  const typed = await ask('POST', '/api/demo/code', { body: code });
  if (typed.status !== 204 || !typed.cookie) {
    throw new Error(
      `The preview did not take the code this deploy handed it: POST /api/demo/code answered ${typed.status}, not 204.`,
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
  return `${doorOpened}: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again, and 404 for a name that is not in the demo data.`;
}
