import { expect, test } from 'vitest';
import { doorOpened, doorOpenedIn, proveTheDoorOpens, resetAndLook } from './door-proof.mjs';

const origin = 'https://preview.example';
const code = 'k7mq-x2vd-9hpn';
const seedToken = 'the-seed-token-of-this-deploy';
const chapter = (/** @type {string} */ name, /** @type {string} */ family) => ({
  slug: name.toLowerCase(),
  name,
  people: ['lead', 'coordinator', 'member1', 'member2', 'member3'].map((person, at) => ({
    person: `${name.toLowerCase()}.${person}`,
    name: `${'ABCDE'[at]}${name.toLowerCase()} ${family}`,
    role: person.replace(/\d/, ''),
  })),
});

/**
 * A stand-in for the preview: the door's routes and the two of a session, as the Worker answers
 * them, with what was asked of it kept. `fault` makes it wrong in one way.
 * @param {{ fault?: string }} [made]
 */
function standIn({ fault } = {}) {
  const proof = '__Host-demo-door=proof-of-this-deploy';
  const session = '__Host-session=session-of-this-deploy';
  const sessions = new Set();
  /** @type {{ path: string, method: string, origin: string | null, cookie: string | null, body: string | null, token: string | null }[]} */
  const asked = [];
  const people = [chapter('Alpha', 'Example'), chapter('Beta', 'Sample')];
  if (fault === 'an eleventh person') {
    people[1]?.people.push({ person: 'beta.guest', name: 'Somebody Real', role: 'member' });
  }
  /** @param {number} status @param {unknown} [body] @param {string} [cookie] */
  const answer = (status, body, cookie) =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: cookie ? { 'Set-Cookie': `${cookie}; Path=/; HttpOnly; Secure` } : {},
    });
  // The version before, whose door was open to everybody, may answer the first requests.
  let before = fault === 'the version before answers twice' ? 2 : 0;
  // Or the version before, with another code, refuses this deploy's code at first.
  let refusals = fault === 'the version before refuses the code twice' ? 2 : 0;
  let taken = false;
  const openToAll = () =>
    fault === 'the door is open to everybody' ||
    (taken && fault === 'the door opens to everybody once the code is taken') ||
    before-- > 0;
  /** @type {typeof fetch} */
  const fetchIt = (input, init = {}) => {
    const headers = new Headers(init.headers);
    const path = typeof input === 'string' ? input.replace(origin, '') : '';
    const method = init.method ?? 'GET';
    const cookie = headers.get('Cookie');
    const body = typeof init.body === 'string' ? init.body : null;
    const token = headers.get('Authorization');
    asked.push({ path, method, origin: headers.get('Origin'), cookie, body, token });
    const reset = () => answer(token === `Bearer ${seedToken}` ? 204 : 401);
    const route = `${method} ${path}`;
    const fromOwnPage = headers.get('Origin') === origin;
    const signedIn = cookie !== null && sessions.has(cookie);
    /** @type {Record<string, () => Response>} */
    const routes = {
      'POST /api/demo/reset': reset,
      'POST /api/demo/reset?connector=forget': reset,
      'POST /api/demo/code': () => {
        const right = fromOwnPage && body === JSON.stringify(code) && refusals-- <= 0;
        if (!right || fault === 'the code is refused') return answer(fromOwnPage ? 401 : 403);
        taken = true;
        return answer(204, undefined, fault === 'no proof is handed over' ? undefined : proof);
      },
      'GET /api/demo/people': () =>
        cookie === proof || openToAll() ? answer(200, people) : answer(401),
      'POST /api/demo/session/alpha.lead': () => {
        const shut = !fromOwnPage || cookie !== proof || fault === 'the lead is refused';
        if (shut) return answer(fromOwnPage ? 401 : 403);
        sessions.add(session);
        return answer(204, undefined, session);
      },
      'POST /api/demo/session/somebody.real': () =>
        answer(fault === 'the door opens for anybody' ? 204 : 404),
      'GET /api/c/alpha/me': () =>
        signedIn
          ? answer(200, {
              chapter: { slug: 'alpha', name: 'Alpha' },
              member: { name: 'Aalpha Example', role: fault === 'not a lead' ? 'member' : 'lead' },
            })
          : answer(401),
      'DELETE /api/session': () => {
        if (fault !== 'signing out ends nothing') sessions.delete(cookie);
        return answer(204);
      },
      'GET /api/session': () =>
        answer(signedIn ? 200 : 401, signedIn ? { chapters: [] } : undefined),
    };
    return Promise.resolve(routes[route]?.() ?? answer(404));
  };
  return { fetch: fetchIt, asked, sessions };
}

test('the deploy goes in with the code: the ten demo people and nobody else, a sign-in as a lead of Alpha, 404 for anybody else, and out again', async () => {
  const preview = standIn();

  const said = await proveTheDoorOpens(preview.fetch, origin, code);

  expect(said).toBe(
    'The demo door opened with its code: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again, and 404 for a name that is not in the demo data.',
  );
  expect(doorOpenedIn(said)).toBe(true);
  expect(preview.asked.map(({ method, path }) => `${method} ${path}`)).toEqual([
    'GET /api/demo/people',
    'POST /api/demo/code',
    'GET /api/demo/people',
    'POST /api/demo/session/alpha.lead',
    'GET /api/c/alpha/me',
    'POST /api/demo/session/somebody.real',
    'DELETE /api/session',
    'GET /api/session',
    'GET /api/demo/people',
  ]);
  // Asked as the preview's own page asks, and it leaves nobody signed in.
  for (const { origin: from } of preview.asked) expect(from).toBe(origin);
  expect(preview.sessions.size).toBe(0);
});

test('the code is sent to the door’s own route and is in nothing else: no address, no header, no word of what is said', async () => {
  const preview = standIn();

  const said = await proveTheDoorOpens(preview.fetch, origin, code);

  // First it asks as a stranger does, with no cookie, and must be told nobody's name.
  // And once more at the end, so that the newest version's answer to a stranger is the last word.
  const [asAStranger, typed, ...others] = preview.asked;
  expect(asAStranger).toMatchObject({ path: '/api/demo/people', cookie: null });
  expect(preview.asked.at(-1)).toEqual(asAStranger);
  expect(typed).toMatchObject({ path: '/api/demo/code', body: JSON.stringify(code) });
  const rest = [asAStranger, ...others];
  expect(JSON.stringify(rest)).not.toContain(code);
  expect(said).not.toContain(code);
});

test('the look asks again while the version before still answers, as the reset before it does', async () => {
  const preview = standIn({ fault: 'the version before answers twice' });
  let waited = 0;

  const said = await proveTheDoorOpens(preview.fetch, origin, code, () => {
    waited += 1;
    return Promise.resolve();
  });

  expect(doorOpenedIn(said)).toBe(true);
  expect(waited).toBe(2);
});

test('the look types the code again while the version before, which has another code, still refuses it', async () => {
  const preview = standIn({ fault: 'the version before refuses the code twice' });
  let waited = 0;

  const said = await proveTheDoorOpens(preview.fetch, origin, code, () => {
    waited += 1;
    return Promise.resolve();
  });

  expect(doorOpenedIn(said)).toBe(true);
  expect(waited).toBe(2);
});

test.each([
  [
    'the door is open to everybody',
    'The preview names its demo people to a browser that has not typed the code: GET /api/demo/people answered 200, not 401.',
  ],
  [
    'the door opens to everybody once the code is taken',
    'The preview names its demo people to a browser that has not typed the code: GET /api/demo/people answered 200, not 401.',
  ],
  [
    'no proof is handed over',
    'The preview did not take the code this deploy handed it: POST /api/demo/code answered 204 without a proof.',
  ],
  ['the lead is refused', 'The preview’s door answered 401, not 204, for alpha.lead.'],
  [
    'the code is refused',
    'The preview did not take the code this deploy handed it: POST /api/demo/code answered 401, not 204.',
  ],
  [
    'an eleventh person',
    'The preview offers 11 people, not the ten of the demo data, or one who is not of it: Somebody Real.',
  ],
  [
    'not a lead',
    'Signed in as alpha.lead, the preview says a member of Alpha, not a lead of Alpha.',
  ],
  [
    'the door opens for anybody',
    'The preview’s door answered 204, not 404, for somebody.real, who is not in the demo data.',
  ],
  [
    'signing out ends nothing',
    'The deploy signed out of the preview and its session still answers: GET /api/session answered 200, not 401.',
  ],
])('a preview where %s fails the deploy, in words that hold no code', async (fault, why) => {
  const preview = standIn({ fault });

  const failed = await proveTheDoorOpens(preview.fetch, origin, code, () => Promise.resolve()).then(
    () => 'It passed.',
    (/** @type {unknown} */ error) => (error instanceof Error ? error.message : String(error)),
  );

  expect(failed).toBe(why);
  expect(failed).not.toContain(code);
  // Whatever went wrong after the sign-in, the deploy asked to be signed out.
  const signedIn = preview.asked.some(({ cookie }) => cookie?.startsWith('__Host-session='));
  const signedOut = preview.asked.some(
    ({ method, path }) => `${method} ${path}` === 'DELETE /api/session',
  );
  expect(signedOut).toBe(signedIn);
});

test('only the deploy’s own line says that the door opened', () => {
  expect(doorOpened).toBe('The demo door opened with its code');
  expect(doorOpenedIn('The demo door keeps its code.')).toBe(false);
  expect(doorOpenedIn(`A step said: ${doorOpened}: everything.`)).toBe(false);
});

// What a deploy does once the new version is sent: the reset, the look, and the line it leaves.
const tail = (/** @type {object} */ made, /** @type {boolean} */ fresh, onGitHub = true) => {
  const preview = standIn(made);
  /** @type {string[]} */
  const said = [];
  const door = { code, fresh, said: 'The demo door has a new code: the preview had none.' };
  const ended = resetAndLook({
    fetch: preview.fetch,
    say: (words) => said.push(words),
    origin,
    seedToken,
    door,
    onGitHub,
    wait: () => Promise.resolve(),
  });
  return { preview, said, ended };
};

test('after a deploy that kept the code: the reset as it is, the look, and on GitHub the line as a note on the job', async () => {
  const { preview, said, ended } = tail({}, false);
  await ended;

  // The seed token goes to the reset, which takes no request without it, and to nothing else.
  const [reset, ...look] = preview.asked;
  expect(reset).toMatchObject({ path: '/api/demo/reset', token: `Bearer ${seedToken}` });
  expect(look.map(({ token }) => token)).toEqual(look.map(() => null));
  expect(said).toEqual([
    'Loading the demo data afresh',
    'Going in through the demo door with its code',
    `::notice title=The demo door::${doorOpened}: the ten demo people and nobody else, a sign-in as a lead of Alpha and out again, and 404 for a name that is not in the demo data.`,
  ]);
  // On a builder's machine the same line is said plainly.
  const here = tail({}, false, false);
  await here.ended;
  expect(doorOpenedIn(here.said.at(-1) ?? '')).toBe(true);
});

test('after a deploy that made a new code: the reset is asked to forget the connector, and GitHub shows a warning that says why', async () => {
  const { preview, said, ended } = tail({}, true);
  await ended;

  expect(preview.asked[0]?.path).toBe('/api/demo/reset?connector=forget');
  expect(said[1]).toBe(
    '::warning title=The demo door has a new code::The demo door has a new code: the preview had none. Every device types the new code once, and the Claude connector is added again: what it kept was forgotten.',
  );
  expect(said.at(-1)).toMatch(/^::notice title=The demo door::/);
});

test('a look that does not find what must be there fails the deploy, and leaves no line that says the door opened', async () => {
  const { said, ended } = tail({ fault: 'an eleventh person' }, false);

  await expect(ended).rejects.toThrow('The preview offers 11 people');
  expect(said.filter((line) => line.includes(doorOpened))).toEqual([]);
});
