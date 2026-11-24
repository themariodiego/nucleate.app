import { expect, it } from 'vitest';
import { timeOfDay } from './dates';

it('says a time of day by the clock of the zone it is asked for, in two digits each', () => {
  const moment = new Date('2026-11-23T08:05:00Z');

  expect(timeOfDay(moment, 'Europe/Copenhagen')).toBe('09:05');
  expect(timeOfDay(moment, 'America/New_York')).toBe('03:05');
  // Midnight is 00, not 24.
  expect(timeOfDay(new Date('2026-11-23T23:00:00Z'), 'Europe/Copenhagen')).toBe('00:00');
});
