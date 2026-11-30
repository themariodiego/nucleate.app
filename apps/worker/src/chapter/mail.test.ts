import { expect, it } from 'vitest';
import { digestMonday } from './digest';

it.each([
  ['Europe/Copenhagen', '2026-03-27T16:00Z', '2026-03-30T07:00:00.000Z'],
  ['America/New_York', '2026-10-31T16:00Z', '2026-11-02T14:00:00.000Z'],
  ['Asia/Kathmandu', '2026-12-06T16:00Z', '2026-12-07T03:15:00.000Z'],
])(
  'schedules the next Monday at nine in %s across calendar and offset changes',
  (zone, now, next) => {
    expect(digestMonday(new Date(now), zone).next.toISOString()).toBe(next);
  },
);
