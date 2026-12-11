import { z } from './zod';

/**
 * The one helper for dates and times. Everything about time zones is asked of the platform, which
 * knows them and keeps them current: no list of zones is written here.
 */

/**
 * The platform's own name for a time zone, written as it writes it (`europe/copenhagen` is
 * `Europe/Copenhagen`), or nothing where it knows none by that name. An offset from UTC is no
 * name: the platform takes `+01:00` for a zone and answers it as written, sign first, where every
 * name of a zone begins with a letter. An offset has no place, and so no summer time.
 */
export function timeZoneNamed(zone: string): string | undefined {
  try {
    const named = new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
    return /^[A-Za-z]/.test(named) ? named : undefined;
  } catch {
    return undefined;
  }
}

/** Whether the platform knows a time zone by this name, an alias such as `UTC` included. */
export const isTimeZone = (zone: string): boolean => timeZoneNamed(zone) !== undefined;

/** A time zone as it is taken from a request: one the platform names, kept by that name. */
export const timeZoneSchema = z
  .string()
  .max(64)
  .refine(isTimeZone)
  .transform((zone) => timeZoneNamed(zone) ?? zone);

/** The time zone this device is set to: where a person's dates start until they choose one. */
export const deviceTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * The time zone a person's dates are told in: their own, if they have chosen one and this
 * platform knows it, and otherwise their device's. A zone that the server keeps and an older
 * browser has never heard of would stop every helper below.
 */
export const timeZoneOrDevice = (zone: string | null): string =>
  zone !== null && isTimeZone(zone) ? zone : deviceTimeZone();

/**
 * Every time zone the platform offers, A to Z by name, with each of `also` among them where the
 * platform knows it only as an alias (a device can be set to `UTC`, which the list leaves out).
 */
export function timeZones(...also: string[]): string[] {
  return [...new Set([...Intl.supportedValuesOf('timeZone'), ...also])].sort();
}

/**
 * A time zone as a person reads it in a menu: its place and how far it stands from UTC today,
 * short enough to read whole on the narrowest phone ("New York (GMT-5)").
 */
export function timeZoneLabel(zone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'shortOffset' });
  const offset = parts.formatToParts(now).find(({ type }) => type === 'timeZoneName')?.value;
  const place = zone.split('/').at(-1) ?? zone;
  return `${place.replaceAll('_', ' ')} (${offset ?? 'GMT'})`;
}

/** A time of day as a person reads it where they are, or in the zone named: "14:05". */
export const timeOfDay = (moment: Date, timeZone = deviceTimeZone()): string =>
  new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone }).format(moment);

/**
 * A day as a person reads it where they are, or in the zone named: "Thu 19 Nov", with its year
 * when that is not this one ("Sun 2 Mar 2025").
 */
export function dayOf(moment: Date, timeZone = deviceTimeZone(), now = new Date()): string {
  const said = (parts: Intl.DateTimeFormatOptions, of: Date) =>
    new Intl.DateTimeFormat('en-GB', { ...parts, timeZone }).format(of);
  const day = said({ weekday: 'short', day: 'numeric', month: 'short' }, moment);
  const year = said({ year: 'numeric' }, moment);
  return year === said({ year: 'numeric' }, now) ? day : `${day} ${year}`;
}

/** A date with its year, as a CV record shows it: "11 Dec 2026". */
export const dayWithYear = (moment: Date, timeZone = deviceTimeZone()): string =>
  new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(moment);

/**
 * The calendar day a moment falls on in a time zone, as a date is kept: "2026-11-19". What a due
 * date is: a day of its chapter's calendar, the same day for every reader, wherever they are.
 */
export function dateIn(moment: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(moment);
  const part = (type: string) => parts.find((one) => one.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

/**
 * A kept date as a person reads it: "Thu 19 Nov", with its year when that is not the year it is
 * where the date's calendar is kept, in `timeZone`. A date is no moment, so it is told as it is
 * kept, and only "this year" is asked of the zone.
 */
export function dayOfDate(date: string, timeZone: string, now = new Date()): string {
  return dayOf(noonOn(date), 'UTC', noonOn(dateIn(now, timeZone)));
}
const noonOn = (day: string) => new Date(`${day}T12:00:00Z`);

/**
 * A kept date as a person reads it where its year is not in question, as an end of this week or
 * of the last is: "Mon 28 Dec", whatever year it is now.
 */
export const dayWithoutYear = (date: string): string => dayOf(noonOn(date), 'UTC', noonOn(date));

/** The weekday of a kept date, short, as a row of a week is named: "Thu". */
export const weekdayOf = (date: string): string =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00Z`),
  );

/** A kept date some days on, or back: "2026-11-19" and 2 is "2026-11-21". The calendar's own arithmetic, with no zone in it. */
export function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T12:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/**
 * The first day of the week a kept date falls in: "2026-12-09", a Wednesday, is in the week of
 * "2026-12-07" where weeks start on Monday. `startsAfterMonday` counts the days from Monday to the
 * day a week starts on, nought to six.
 */
export function startOfWeek(date: string, startsAfterMonday = 0): string {
  const afterMonday = (new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(date, -((afterMonday - startsAfterMonday + 7) % 7));
}

/** How far a zone's clock stands from UTC at a moment, in minutes, summer time included. */
function offsetAt(moment: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(moment);
  const part = (type: string) => Number(parts.find((one) => one.type === type)?.value ?? 0);
  const wall = Date.UTC(
    part('year'),
    part('month') - 1,
    part('day'),
    part('hour'),
    part('minute'),
    part('second'),
  );
  return Math.round((wall - moment.getTime()) / 60_000);
}

/**
 * The moment a kept date reaches an hour of the day in a zone: "2026-11-19" at 9 in Copenhagen is
 * 08:00Z. Asked of the platform twice, so that a day on which the clocks change is read by the
 * offset that holds at that hour and not at midnight.
 */
export function momentOf(date: string, hour: number, timeZone: string, minute = 0): Date {
  const [year = 0, month = 1, day = 1] = date.split('-').map(Number);
  const asUtc = Date.UTC(year, month - 1, day, hour, minute);
  let moment = new Date(asUtc);
  for (let twice = 0; twice < 2; twice++) {
    moment = new Date(asUtc - offsetAt(moment, timeZone) * 60_000);
  }
  return moment;
}

/**
 * The chapter's week a moment is in, by its zone's calendar: its first date, and the instants it
 * starts and ends. `startsAfterMonday` counts the days from Monday to the day a week starts on.
 */
export function weekOf(moment: Date, timeZone: string, startsAfterMonday: number) {
  const first = startOfWeek(dateIn(moment, timeZone), startsAfterMonday);
  return {
    first,
    from: firstInstantOfDate(first, timeZone),
    until: firstInstantOfDate(addDays(first, 7), timeZone),
  };
}

/** The first instant of an existing calendar date, even when midnight is skipped or repeated. */
export function firstInstantOfDate(date: string, timeZone: string): Date {
  const utc = Date.parse(date + 'T00:00:00Z');
  const day = 86_400_000;
  // Use the preceding offset first so that a repeated midnight opens on its first occurrence.
  const candidate = utc - offsetAt(new Date(utc - day), timeZone) * 60_000;
  const onOrAfter = (ms: number) => dateIn(new Date(ms), timeZone) >= date;
  if (onOrAfter(candidate) && !onOrAfter(candidate - 1)) return new Date(candidate);

  // A clock change can cross the date boundary without ever showing midnight. UTC ± one day
  // brackets that change in every zone. Narrow it to the instant the chapter date changes.
  let before = utc - day;
  let after = utc + day;
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2);
    if (onOrAfter(middle)) after = middle;
    else before = middle;
  }
  return new Date(after);
}
