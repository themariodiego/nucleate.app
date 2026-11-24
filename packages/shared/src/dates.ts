/**
 * The one helper for dates and times. Everything about time zones is asked of the platform, which
 * knows them and keeps them current: no list of zones is written here.
 */

/**
 * The platform's own name for a time zone, written as it writes it (`europe/copenhagen` is
 * `Europe/Copenhagen`), or nothing where it knows none by that name.
 */
export function timeZoneNamed(zone: string): string | undefined {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

/** Whether the platform knows a time zone by this name, an alias such as `UTC` included. */
export const isTimeZone = (zone: string): boolean => timeZoneNamed(zone) !== undefined;

/** The time zone this device is set to: where a person's dates start until they choose one. */
export const deviceTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Every time zone the platform offers, A to Z by name, with `also` among them where the platform
 * knows it only as an alias (a device can be set to `UTC`, which the list leaves out).
 */
export function timeZones(also: string): string[] {
  const offered = Intl.supportedValuesOf('timeZone');
  return offered.includes(also) ? offered : [...offered, also].sort();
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
