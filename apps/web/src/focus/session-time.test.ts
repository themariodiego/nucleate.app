import { expect, it } from 'vitest';
import { clockOf, countsDown, secondsShown, sleptSince, untilNextSecond } from './session-time';

const minute = 60_000;

it.each([
  [0, '0:00'],
  [7, '0:07'],
  [59, '0:59'],
  [60, '1:00'],
  [1499, '24:59'],
  [3000, '50:00'],
  [3599, '59:59'],
  [3600, '1:00:00'],
  [5400, '1:30:00'],
  [14_399, '3:59:59'],
  [14_400, '4:00:00'],
])('reads %d seconds as %s', (seconds, shown) => {
  expect(clockOf(seconds)).toBe(shown);
});

it('counts a session with a length down, and one with no limit up', () => {
  expect(countsDown({ minutes: 25 })).toBe(true);
  expect(countsDown({ minutes: null })).toBe(false);
});

it.each([
  ['starts at its whole length', 25, 0, 1500],
  ['keeps the full minute for the first second', 25, 999, 1500],
  ['a second is gone once it has passed', 25, 1000, 1499],
  ['one second is left to the end', 25, 25 * minute - 1, 1],
  ['nothing is left at its length', 25, 25 * minute, 0],
  ['nor after it', 25, 26 * minute, 0],
  ['an hour and a half', 90, 0, 5400],
  ['no limit starts at nought', null, 0, 0],
  ['no limit shows a second once it has passed', null, 999, 0],
  ['no limit, a second in', null, 1000, 1],
  ['no limit never shows more than four hours', null, 500 * minute, 14_400],
  ['a count behind nought shows nought', null, -5, 0],
] as const)('%s', (_, minutes, ms, seconds) => {
  expect(secondsShown({ minutes }, ms)).toBe(seconds);
});

it('says how long the seconds shown stay as they are: to the next whole second of the count', () => {
  expect(untilNextSecond(0)).toBe(1000);
  expect(untilNextSecond(250)).toBe(750);
  expect(untilNextSecond(1999)).toBe(1);
  expect(untilNextSecond(2000)).toBe(1000);
  expect(untilNextSecond(-40)).toBe(1000);
});

it.each([
  ['both clocks ran the same', 60_000, 60_000, false],
  ['the wall clock was corrected by a little', 64_000, 60_000, false],
  ['five seconds ahead is not yet a sleep', 65_000, 60_000, false],
  ['the device slept for an hour', 3_660_000, 60_000, true],
  ['the wall clock was set back', 0, 60_000, false],
] as const)('sees a sleep by the wall clock running ahead: %s', (_, wall, steady, slept) => {
  expect(sleptSince(wall, steady)).toBe(slept);
});
