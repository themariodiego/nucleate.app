import { expect, test } from 'vitest';
import { codeForTheDoor, keptDemoCode, newDemoCode, withoutValues } from './demo-code.mjs';

/** What Cloudflare answers about a Worker's settings, cut to its bindings. */
const settings = (/** @type {unknown[]} */ ...bindings) => ({ bindings });
const kept = { name: 'DEMO_CODE', type: 'plain_text', text: 'k7mq-x2vd-9hpn' };

test('a new code is twelve letters and digits that are not mistaken for each other, in three groups', () => {
  const codes = Array.from({ length: 200 }, newDemoCode);

  for (const code of codes)
    expect(code).toMatch(/^[0-9a-hjkmnp-tv-z]{4}(-[0-9a-hjkmnp-tv-z]{4}){2}$/);
  // Random: 60 bits each, so no two of two hundred are the same, and every symbol turns up.
  expect(new Set(codes).size).toBe(200);
  expect(new Set(codes.join('').replaceAll('-', '')).size).toBe(32);
});

test('the code the preview has is read from its plain variable, and from nothing else', () => {
  expect(
    keptDemoCode(settings({ name: 'ENVIRONMENT', type: 'plain_text', text: 'preview' }, kept)),
  ).toBe('k7mq-x2vd-9hpn');
  // A secret has no text to read, and a code shorter than the door takes opens nothing.
  expect(keptDemoCode(settings({ name: 'DEMO_CODE', type: 'secret_text' }))).toBeUndefined();
  expect(keptDemoCode(settings({ ...kept, text: 'k7mq-x2vd-9' }))).toBeUndefined();
  expect(keptDemoCode(settings({ ...kept, name: 'SEED_TOKEN' }))).toBeUndefined();
  for (const unreadable of [undefined, null, {}, { bindings: 'none' }, settings(null)]) {
    expect(keptDemoCode(unreadable)).toBeUndefined();
  }
});

test('a deploy keeps the code the preview has, so that a device types it once', async () => {
  expect(await codeForTheDoor(() => Promise.resolve(settings(kept)))).toEqual({
    code: 'k7mq-x2vd-9hpn',
    said: 'The demo door keeps its code.',
  });
});

test('a deploy makes a new code where the preview has none, and where its settings cannot be read: the door is never left open', async () => {
  const none = await codeForTheDoor(() => Promise.resolve(settings()));
  expect(none.code).toMatch(/^[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}$/);
  expect(none.said).toBe('The demo door has a new code: the preview had none.');

  const refused = new Error('Reading the preview’s settings failed with status 403.');
  const unread = await codeForTheDoor(() => Promise.reject(refused));
  expect(unread.code).not.toBe(none.code);
  expect(unread.said).toBe(
    'The demo door has a new code: Reading the preview’s settings failed with status 403.',
  );
});

test('what a deploy prints names a secret and never shows one', () => {
  const said = 'env.DEMO_CODE ("k7mq-x2vd-9hpn")\nenv.SEED_TOKEN 0123abcd, twice: 0123abcd';

  expect(
    withoutValues(said, { 'the demo door’s code': 'k7mq-x2vd-9hpn', 'the seed token': '0123abcd' }),
  ).toBe(
    'env.DEMO_CODE ("[the demo door’s code]")\nenv.SEED_TOKEN [the seed token], twice: [the seed token]',
  );
});
