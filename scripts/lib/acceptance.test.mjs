import { expect, test } from 'vitest';
import { epicOf, sentBack } from './acceptance.mjs';

test.each([
  ['epic/1-foundations', 1],
  ['epic/12-install-release-and-trust', 12],
  ['story/na-17', undefined],
  ['chore/epic/1-tidy', undefined],
  ['main', undefined],
  ['epic/foundations', undefined],
])('the branch %s belongs to epic %s', (branch, epic) => {
  expect(epicOf(branch)).toBe(epic);
});

test.each([
  ['send back NA-17: The video stops early.', 'NA-17', 'The video stops early.'],
  [
    '  Send back na-17 :  Two things.\n\n1. The logo.\n2. The link.  ',
    'NA-17',
    'Two things.\n\n1. The logo.\n2. The link.',
  ],
  ['send back NA-13: see https://example.org/a:b', 'NA-13', 'see https://example.org/a:b'],
])('%j returns %s with its reason', (comment, key, reason) => {
  expect(sentBack(comment)).toEqual({ key, reason });
});

test.each([
  'Looks good so far.',
  'send back NA-17',
  'send back NA-17:',
  'send back NA-17:   ',
  'send back: the logo is cut off',
  'Please send back NA-17: the logo is cut off',
  'send back 17: the logo is cut off',
  '',
])('%j is no command to return a story', (comment) => {
  expect(sentBack(comment)).toBeUndefined();
});
