import { expect, it } from 'vitest';
import { answerBy, askAt, dueSoonDay, nudgeRules, snoozedUntil } from './nudges';

it('names the days and hours of the nudges: two days before, a week quiet, three days to answer, a day of snooze, at nine', () => {
  expect(nudgeRules).toEqual({
    morningHour: 9,
    daysBeforeDue: 2,
    quietAfterDays: 7,
    answerWithinDays: 3,
    snoozeForHours: 24,
  });
  expect(dueSoonDay('2026-12-03')).toBe('2026-12-01');
  const at = new Date('2026-12-01T09:00:00Z');
  expect(askAt(at).toISOString()).toBe('2026-12-08T09:00:00.000Z');
  expect(answerBy(at).toISOString()).toBe('2026-12-04T09:00:00.000Z');
  expect(snoozedUntil(at).toISOString()).toBe('2026-12-02T09:00:00.000Z');
});
