import { expect, test } from 'vitest';
import { previewHasLeft } from './address-before.mjs';

const before = 'https://before.example';
const worker = 'nucleate-app-preview';

/**
 * A stand-in for whatever stands at the address the preview had before, with what was asked of it
 * kept. Each look is answered by the next of `stands`, and by the last one from then on:
 * - `the preview`: the app, whose demo door is shut to a stranger
 * - `the preview with its door open`: the app, whose demo door names its people to anybody
 * - `the app without a door`: the app as a build without the demo routes answers, as production will
 * - `the app, whose door does not answer`: the app, and a request for the door that fails
 * - `another site`: a page for every address, as a link hub or an error page of Cloudflare's is
 * - `a redirect to the preview`: every address sends a browser on to the preview's new one. Asked
 *   by something that follows, it is the preview that answers
 * - `nothing`: no record, no answer
 * @param {string[]} stands
 */
function addressWhere(...stands) {
  /** @type {{ method: string, path: string, headers: [string, string][], body: unknown, redirect: unknown }[]} */
  const asked = [];
  let looks = 0;
  let waited = 0;
  const json = (/** @type {number} */ status, /** @type {unknown} */ body) =>
    new Response(body === undefined ? null : JSON.stringify(body), { status });
  /** @type {typeof fetch} */
  const fetchIt = (input, init = {}) => {
    const path = typeof input === 'string' ? input.replace(before, '') : '';
    // A look begins with the question whether the app answers at all.
    if (path === '/api/health') looks += 1;
    let standing = stands[Math.min(looks, stands.length) - 1] ?? 'nothing';
    const headers = Array.from(new Headers(init.headers));
    const { method = 'GET', body, redirect } = init;
    asked.push({ method, path, headers, body, redirect });
    if (standing === 'nothing') return Promise.reject(new TypeError('fetch failed'));
    if (standing === 'a redirect to the preview') {
      if (redirect === 'manual') {
        const Location = `https://preview.example${path}`;
        return Promise.resolve(new Response(null, { status: 301, headers: { Location } }));
      }
      standing = 'the preview';
    }
    if (standing === 'another site') {
      return Promise.resolve(new Response('<!doctype html><title>Links</title>', { status: 200 }));
    }
    if (path === '/api/health') return Promise.resolve(json(200, { app: 'nucleate.app' }));
    if (standing === 'the app, whose door does not answer') {
      return Promise.reject(new TypeError('fetch failed'));
    }
    const door = { 'the preview': 401, 'the preview with its door open': 200 }[standing] ?? 404;
    return Promise.resolve(json(door, door === 200 ? [] : undefined));
  };
  return {
    fetch: fetchIt,
    before,
    worker,
    // Time passes only when the look waits: five seconds each time.
    wait: () => {
      waited += 5000;
      return Promise.resolve();
    },
    now: () => waited,
    asked,
    looks: () => looks,
  };
}

const notThePreviews = (/** @type {string} */ found) =>
  `The address the preview had before, before.example, is not the preview’s any more: ${found}.`;
/** @param {number} times @param {string} stands */
const running = (times, stands) => Array.from({ length: times }, () => stands);

test.each([
  [
    'another site',
    'what answers there is not this app (GET /api/health answered 200, and not as nucleate.app)',
  ],
  // The address alone is asked: where it sends a browser on to is not what stands at it.
  [
    'a redirect to the preview',
    'what answers there is not this app (GET /api/health answered 301, and not as nucleate.app)',
  ],
  [
    'the app without a door',
    'the app that answers there has no demo door (GET /api/demo/people answered 404)',
  ],
])(
  'where %s stands at the address the preview had before, the deploy says so in one line',
  async (stands, found) => {
    const address = addressWhere(stands);

    expect(await previewHasLeft(address)).toBe(notThePreviews(found));
    expect(address.looks()).toBe(1);
  },
);

test('where nothing answers at all, the look is made again before that is believed: twice running', async () => {
  const address = addressWhere('nothing');

  expect(await previewHasLeft(address)).toBe(notThePreviews('nothing answered there, asked twice'));
  expect(address.looks()).toBe(2);
  // Five seconds lie between the two.
  expect(address.now()).toBe(5000);
});

test.each([
  // One request that failed is no verdict: the preview may still stand there.
  ['is the preview’s again', ['nothing', 'the preview', 'nothing', 'nothing'], 4],
  // What answers after a silence is judged as itself.
  ['is this app without a door', ['nothing', 'the app without a door'], 2],
  // A silence when the minute is over still gets its second look.
  ['falls at the end of the minute', [...running(12, 'the preview'), 'nothing', 'nothing'], 14],
])('a look that got no answer is not believed alone: one that %s', async (_, stands, looks) => {
  const address = addressWhere(...stands);

  expect(await previewHasLeft(address)).toContain('is not the preview’s any more');
  expect(address.looks()).toBe(looks);
});

test('a preview that answers again after one silence, and for the rest of the minute, fails the deploy', async () => {
  const address = addressWhere('nothing', 'the preview');

  await expect(previewHasLeft(address)).rejects.toThrow(
    'The preview still answers at before.example',
  );
});

test('it asks as a stranger asks, hands that address nothing of the deploy, and follows it nowhere', async () => {
  const address = addressWhere('the app without a door');

  await previewHasLeft(address);

  // The address is kept for somebody else: no code, no token, no cookie, and nothing but questions.
  // And it alone is asked: an address it sends a browser on to is another's.
  const asStranger = { method: 'GET', headers: [], body: undefined, redirect: 'manual' };
  expect(address.asked).toEqual([
    { ...asStranger, path: '/api/health' },
    { ...asStranger, path: '/api/demo/people' },
  ]);
});

test('while the preview still answers there, in the seconds after the deploy, the look is made again until it has left', async () => {
  const address = addressWhere('the preview', 'the preview with its door open', 'another site');

  expect(await previewHasLeft(address)).toContain('is not the preview’s any more');
  expect(address.looks()).toBe(3);
});

test.each([
  ['the preview', 'GET /api/demo/people answered 401 there, not 404'],
  ['the preview with its door open', 'GET /api/demo/people answered 200 there, not 404'],
  // Only a door that says it is not there is taken for none.
  [
    'the app, whose door does not answer',
    'the app answers there, and GET /api/demo/people did not answer',
  ],
])(
  'where %s still stands there a minute after the deploy, the deploy fails and says what a person does',
  async (stands, found) => {
    const address = addressWhere(stands);

    await expect(previewHasLeft(address)).rejects.toThrow(
      `The preview still answers at before.example, the address it had before, a minute after the deploy: ${found}. ` +
        'The deploy did not take that address from the Worker, and it is kept for real members. ' +
        'In the Cloudflare dashboard: Workers & Pages, the Worker nucleate-app-preview, Settings, ' +
        'Domains & Routes, and remove before.example there. Then start the deploy again. ' +
        'docs/PREVIEW.md, section 1, has the steps.',
    );
    // Asked every five seconds for a minute, and then no more.
    expect(address.looks()).toBe(13);
  },
);
