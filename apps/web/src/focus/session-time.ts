import { focusMostMs, type FocusSession } from '@nucleate/shared/focus';

/** What a session's time is of: of a session with a length, what is left; with no limit, what was worked. */
export const countsDown = ({ minutes }: Pick<FocusSession, 'minutes'>) => minutes !== null;

/**
 * The seconds a session shows when it has counted so many milliseconds. What is left is rounded
 * up, so that a session of 25 minutes starts at 25:00 and reads 0:00 only when it is complete;
 * what was worked is rounded down, so that a second shows once it has passed.
 */
export function secondsShown(session: Pick<FocusSession, 'minutes'>, ms: number): number {
  const most = focusMostMs(session.minutes);
  const counted = Math.min(Math.max(ms, 0), most);
  return countsDown(session) ? Math.ceil((most - counted) / 1000) : Math.floor(counted / 1000);
}

/**
 * How long the seconds shown stay as they are, in milliseconds: both ways of counting change at
 * each whole second of the count, since a length is whole seconds.
 */
export const untilNextSecond = (ms: number) => 1000 - (Math.max(ms, 0) % 1000);

const two = (n: number) => String(n).padStart(2, '0');

/** Seconds as a clock reads them: `24:59`, `0:07`, and from an hour on `1:30:00`. */
export function clockOf(seconds: number): string {
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60];
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
