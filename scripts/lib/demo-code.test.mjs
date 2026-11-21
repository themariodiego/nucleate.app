import { expect, test } from 'vitest';
import { codeForTheDoor, deployOfThePreview, newDemoCode, withoutValues } from './demo-code.mjs';

/** What Cloudflare answers about a Worker's settings, cut to its bindings. */
const settings = (/** @type {unknown[]} */ ...bindings) => ({ bindings });
const kept = { name: 'DEMO_CODE', type: 'plain_text', text: 'k7mq-x2vd-9hpn' };
const environment = { name: 'ENVIRONMENT', type: 'plain_text', text: 'preview' };
/** @param {unknown} answered what the preview's settings are read as */
const doorWith = (answered) => codeForTheDoor(() => Promise.resolve(answered));
const aNewCode = /^[0-9a-hjkmnp-tv-z]{4}(-[0-9a-hjkmnp-tv-z]{4}){2}$/;

test('a new code is twelve letters and digits that are not mistaken for each other, in three groups', () => {
  const codes = Array.from({ length: 200 }, newDemoCode);

  for (const code of codes) expect(code).toMatch(aNewCode);
  // Random: 60 bits each, so no two of two hundred are the same, and every symbol turns up.
  expect(new Set(codes).size).toBe(200);
  expect(new Set(codes.join('').replaceAll('-', '')).size).toBe(32);
});

test('a deploy keeps the code the preview has, so that a device types it once', async () => {
  expect(await doorWith(settings(environment, kept))).toEqual({
    code: 'k7mq-x2vd-9hpn',
    fresh: false,
    said: 'The demo door keeps its code.',
    replaced: undefined,
  });
});

test.each([
  ['no variable', settings(environment)],
  ['a secret, which has no text to read', settings({ name: 'DEMO_CODE', type: 'secret_text' })],
  ['the code under another name', settings({ ...kept, name: 'SEED_TOKEN' })],
  ['nothing that can be read as settings', { bindings: 'none' }],
  ['no settings at all', undefined],
])('a deploy makes a new code where the preview has %s', async (_, answered) => {
  const door = await doorWith(answered);

  expect(door.code).toMatch(aNewCode);
  expect(door).toMatchObject({
    fresh: true,
    said: 'The demo door has a new code: the preview had none.',
  });
});

test.each([
  'a code made by hand',
  'k7mq-x2vd-9',
  'K7MQ-X2VD-9HPN',
  'k7mqx2vd9hpn',
  '12 "quoted" \\',
])(
  'a deploy replaces %j, which is not a code a deploy makes, and says so without saying it',
  async (text) => {
    const door = await doorWith(settings({ ...kept, text }));

    expect(door.code).toMatch(aNewCode);
    expect(door).toMatchObject({
      fresh: true,
      said: 'The demo door has a new code: the preview’s was not one a deploy makes, and is replaced.',
      // Kept for one thing: so that it is blanked wherever Wrangler prints the preview's settings.
      replaced: text,
    });
  },
);

test('a deploy makes a new code where the preview’s settings cannot be read: the door is never left open', async () => {
  const refused = new Error('Reading the preview’s settings failed with status 403.');

  const door = await codeForTheDoor(() => Promise.reject(refused));

  expect(door.code).toMatch(aNewCode);
  expect(door).toMatchObject({
    fresh: true,
    said: 'The demo door has a new code: Reading the preview’s settings failed with status 403.',
  });
});

test('the code is handed to Wrangler as a variable on its command line, beside whatever else a deploy is told', () => {
  expect(deployOfThePreview('k7mq-x2vd-9hpn', '--dry-run')).toEqual([
    ...['deploy', '--env', 'preview', '--cwd', '../web'],
    ...['--var', 'DEMO_CODE:k7mq-x2vd-9hpn', '--dry-run'],
  ]);
});

test('what a deploy prints names a value and never shows one, as it is or as JSON writes it', () => {
  const byHand = '12 "quoted" \\';
  const said = [
    'env.DEMO_CODE ("k7mq-x2vd-9hpn")',
    'env.SEED_TOKEN 0123abcd, twice: 0123abcd',
    `-  "DEMO_CODE": ${JSON.stringify(byHand)}`,
    `as it is: ${byHand}`,
  ].join('\n');
  const values = { 'the demo door’s code': 'k7mq-x2vd-9hpn', 'the seed token': '0123abcd' };

  expect(withoutValues(said, { ...values, 'the code before': byHand, nothing: undefined })).toBe(
    [
      'env.DEMO_CODE ("[the demo door’s code]")',
      'env.SEED_TOKEN [the seed token], twice: [the seed token]',
      '-  "DEMO_CODE": "[the code before]"',
      'as it is: [the code before]',
    ].join('\n'),
  );
});
