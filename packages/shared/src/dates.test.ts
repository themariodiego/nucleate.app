import { expect, it } from 'vitest';
import {
  addDays,
  dateIn,
  dayOf,
  dayOfDate,
  dayWithYear,
  dayWithoutYear,
  deviceTimeZone,
  firstInstantOfDate,
  isTimeZone,
  momentOf,
  startOfWeek,
  timeOfDay,
  timeZoneNamed,
  timeZoneOrDevice,
  weekdayOf,
  weekOf,
} from './dates';

it('says a time of day by the clock of the zone it is asked for, in two digits each', () => {
  const moment = new Date('2026-11-23T08:05:00Z');

  expect(timeOfDay(moment, 'Europe/Copenhagen')).toBe('09:05');
  expect(timeOfDay(moment, 'America/New_York')).toBe('03:05');
  // Midnight is 00, not 24.
  expect(timeOfDay(new Date('2026-11-23T23:00:00Z'), 'Europe/Copenhagen')).toBe('00:00');
});

it('says a day as a person reads it, by the calendar of the zone, with its year only when that is another', () => {
  const now = new Date('2026-11-24T12:00:00Z');

  expect(dayOf(new Date('2026-11-19T13:05:00Z'), 'Europe/Copenhagen', now)).toBe('Thu 19 Nov');
  // Late on the 19th in Copenhagen is the 20th in Tokyo.
  expect(dayOf(new Date('2026-11-19T22:30:00Z'), 'Asia/Tokyo', now)).toBe('Fri 20 Nov');
  expect(dayOf(new Date('2025-03-02T10:00:00Z'), 'Europe/Copenhagen', now)).toBe('Sun 2 Mar 2025');
});

it('says a record date with its year in the requested time zone', () => {
  expect(dayWithYear(new Date('2026-12-11T12:00:00Z'), 'Europe/Copenhagen')).toBe('11 Dec 2026');
  expect(dayWithYear(new Date('2026-12-31T23:30:00Z'), 'Europe/Copenhagen')).toBe('1 Jan 2027');
});

it('knows a time zone by a name the platform has for it, and never by an offset from UTC', () => {
  expect(timeZoneNamed('europe/copenhagen')).toBe('Europe/Copenhagen');
  expect(isTimeZone('UTC')).toBe(true);
  // The platform itself takes an offset for a zone ("+01:00"): it has no place and no summer time.
  for (const offset of ['+01:00', '-2359', '+23']) expect(isTimeZone(offset), offset).toBe(false);
  expect(isTimeZone('Mars/Olympus_Mons')).toBe(false);
});

it('tells a reader’s dates in their own time zone, and in their device’s when this platform does not know theirs', () => {
  expect(timeZoneOrDevice('Asia/Tokyo')).toBe('Asia/Tokyo');
  expect(timeZoneOrDevice(null)).toBe(deviceTimeZone());
  // A zone the server keeps and this browser has never heard of would stop the date helper.
  const unknown = 'Mars/Olympus_Mons';
  expect(() => dayOf(new Date(), unknown)).toThrow(RangeError);
  expect(timeZoneOrDevice(unknown)).toBe(deviceTimeZone());
  expect(dayOf(new Date('2026-11-19T12:00:00Z'), timeZoneOrDevice(unknown))).toMatch(/Nov/);
});

it('says which day of a zone’s calendar a moment falls on, as a date is kept', () => {
  const lateOnThe19th = new Date('2026-11-19T22:30:00Z');

  expect(dateIn(lateOnThe19th, 'Europe/Copenhagen')).toBe('2026-11-19');
  expect(dateIn(lateOnThe19th, 'Asia/Tokyo')).toBe('2026-11-20');
  expect(dateIn(new Date('2027-01-01T03:00:00Z'), 'America/New_York')).toBe('2026-12-31');
});

it('tells a kept date as the day it is, the same for every reader, with its year when the zone’s year is another', () => {
  const now = new Date('2026-11-24T12:00:00Z');

  for (const zone of ['Europe/Copenhagen', 'Asia/Tokyo', 'America/Los_Angeles']) {
    expect(dayOfDate('2026-12-01', zone, now), zone).toBe('Tue 1 Dec');
  }
  expect(dayOfDate('2027-03-12', 'Europe/Copenhagen', now)).toBe('Fri 12 Mar 2027');
  // In the first hours of the new year in Tokyo it is still the old one in Los Angeles.
  const newYear = new Date('2026-12-31T16:00:00Z');
  expect(dayOfDate('2027-01-05', 'Asia/Tokyo', newYear)).toBe('Tue 5 Jan');
  expect(dayOfDate('2027-01-05', 'America/Los_Angeles', newYear)).toBe('Tue 5 Jan 2027');
});

it('tells a kept date with no year where the year is not in question, on either side of a year’s end', () => {
  expect(['2026-12-28', '2027-01-03', '2026-11-19'].map(dayWithoutYear)).toEqual([
    'Mon 28 Dec',
    'Sun 3 Jan',
    'Thu 19 Nov',
  ]);
});

it('moves a kept date by whole days, across a month’s end and a year’s, with no zone in it', () => {
  expect(addDays('2026-11-19', 2)).toBe('2026-11-21');
  expect(addDays('2026-11-30', 2)).toBe('2026-12-02');
  expect(addDays('2027-01-01', -2)).toBe('2026-12-30');
  expect(addDays('2026-11-19', 0)).toBe('2026-11-19');
});

it('finds the first day of a date’s week, whichever day weeks start on', () => {
  // 7 December 2026 is a Monday.
  for (const day of ['2026-12-07', '2026-12-09', '2026-12-13'])
    expect(startOfWeek(day), day).toBe('2026-12-07');
  expect(startOfWeek('2026-12-14')).toBe('2026-12-14');
  // A week from Sunday (six days after Monday) and one from Wednesday (two).
  expect(startOfWeek('2026-12-09', 6)).toBe('2026-12-06');
  expect(startOfWeek('2026-12-06', 6)).toBe('2026-12-06');
  expect(startOfWeek('2026-12-08', 2)).toBe('2026-12-02');
  // Across a year's end.
  expect(startOfWeek('2027-01-02')).toBe('2026-12-28');
  expect(['2026-12-07', '2026-12-13', '2027-01-02'].map(weekdayOf)).toEqual(['Mon', 'Sun', 'Sat']);
});

it('finds the moment a date reaches an hour in a zone, in winter and in summer, and on the day the clocks change', () => {
  expect(momentOf('2026-11-19', 9, 'Europe/Copenhagen').toISOString()).toBe(
    '2026-11-19T08:00:00.000Z',
  );
  expect(momentOf('2026-07-01', 9, 'Europe/Copenhagen').toISOString()).toBe(
    '2026-07-01T07:00:00.000Z',
  );
  // The clocks go back at 03:00 on 25 October 2026: by nine, Copenhagen is an hour from UTC again.
  expect(momentOf('2026-10-25', 9, 'Europe/Copenhagen').toISOString()).toBe(
    '2026-10-25T08:00:00.000Z',
  );
  expect(momentOf('2026-11-19', 9, 'UTC').toISOString()).toBe('2026-11-19T09:00:00.000Z');
  expect(momentOf('2026-11-19', 9, 'Pacific/Kiritimati').toISOString()).toBe(
    '2026-11-18T19:00:00.000Z',
  );
});

it.each([
  ['America/Santiago', '2026-09-06', '2026-09-06T04:00:00.000Z'], // Midnight is skipped.
  ['America/Havana', '2026-11-01', '2026-11-01T04:00:00.000Z'], // Midnight occurs twice.
  ['America/Nuuk', '2024-03-31', '2024-03-31T01:00:00.000Z'], // The preceding night skips 23:00.
  ['Pacific/Kiritimati', '2026-11-19', '2026-11-18T10:00:00.000Z'],
])('finds the first real instant in %s on %s', (zone, date, instant) => {
  expect(firstInstantOfDate(date, zone).toISOString()).toBe(instant);
});

it('gives the chapter’s week a moment is in: its first date, and the instants it starts and ends, by the zone’s calendar', () => {
  // Wednesday 9 December 2026, 23:30 in UTC, is Thursday 00:30 in Copenhagen.
  const late = new Date('2026-12-09T23:30:00Z');
  expect(weekOf(late, 'UTC', 3)).toEqual({
    first: '2026-12-03',
    from: new Date('2026-12-03T00:00:00Z'),
    until: new Date('2026-12-10T00:00:00Z'),
  });
  expect(weekOf(late, 'Europe/Copenhagen', 3)).toEqual({
    first: '2026-12-10',
    from: new Date('2026-12-09T23:00:00Z'),
    until: new Date('2026-12-16T23:00:00Z'),
  });
  // The instant a week starts is in that week; the one before it is in the week before.
  const week = weekOf(late, 'UTC', 0);
  expect(weekOf(week.from, 'UTC', 0).first).toBe(week.first);
  expect(weekOf(new Date(week.from.getTime() - 1), 'UTC', 0).first).toBe('2026-11-30');
  // A week across the day the clocks go forward, Sunday 28 March 2027, is an hour short.
  const spring = weekOf(new Date('2027-03-25T12:00:00Z'), 'Europe/Copenhagen', 0);
  expect(spring.until.getTime() - spring.from.getTime()).toBe((7 * 24 - 1) * 3_600_000);
});
