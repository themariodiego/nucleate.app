import { expect, it } from 'vitest';
import { settingsToWrite } from './local-settings.mjs';

const example = {
  SESSION_SECRET: '',
  EMAIL_PROVIDER: 'outbox',
  RESEND_API_KEY: '',
  SEED_TOKEN: '',
};
let made = 0;
const fresh = () => `fresh-${(made += 1)}`;

it('gives every name of the example a value on a first run: a fresh secret each, or the default', () => {
  const first = settingsToWrite(example, {}, fresh);
  expect(Object.keys(first)).toEqual(Object.keys(example));
  expect(first).toMatchObject({ EMAIL_PROVIDER: 'outbox', RESEND_API_KEY: '' });
  expect(first.SESSION_SECRET).toMatch(/^fresh-\d+$/);
  expect(first.SEED_TOKEN).toMatch(/^fresh-\d+$/);
  expect(first.SESSION_SECRET).not.toBe(first.SEED_TOKEN);
});

it('keeps every value on a second run, the secrets among them', () => {
  const first = settingsToWrite(example, {}, fresh);
  expect(settingsToWrite(example, first, fresh)).toEqual(first);
});

it('never writes over a value a person has set, under a name of the example or one of their own', () => {
  const byHand = { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'a-key', APP_ORIGIN: 'http://x.test' };
  expect(settingsToWrite(example, byHand, fresh)).toMatchObject(byHand);
});

it('takes an empty value for none: a secret gets a fresh one, anything else its default', () => {
  const emptied = { SEED_TOKEN: '', EMAIL_PROVIDER: '' };
  expect(settingsToWrite(example, emptied, () => 'fresh')).toMatchObject({
    SEED_TOKEN: 'fresh',
    EMAIL_PROVIDER: 'outbox',
  });
});
