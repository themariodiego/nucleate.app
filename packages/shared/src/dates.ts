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
