import { expect, test } from 'vitest';
import { freshMark } from './fresh-mark.mjs';

test('a mark is hex digits that fit a short name and an email', () => {
  expect(freshMark()).toMatch(/^[0-9a-f]+$/);
  // A short name is at most 32 characters, `gamma-` and the mark included.
  expect(`gamma-${freshMark()}`.length).toBeLessThanOrEqual(32);
});

test('a hundred whole runs take no short name of the ten thousand chapters the directory keeps', () => {
  // The directory on a build machine, and the five hundred chapters one run of the suite starts.
  // With three bytes a mark, about thirty of these runs took a kept name; with six, one in 5e5.
  const kept = new Set(Array.from({ length: 10_000 }, freshMark));
  const runs = Array.from({ length: 100 }, () => Array.from({ length: 500 }, freshMark));
  expect(runs.flat().filter((mark) => kept.has(mark))).toEqual([]);
});
