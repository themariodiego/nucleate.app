import type { FocusSession } from '@nucleate/shared/focus';
import { focusWords as words } from '../text';
import { clockOf, countsDown, secondsShown } from './session-time';

/**
 * A session's time as its card shows it, in figures of one width so that nothing shifts as it
 * counts: what is left of a length, or what has been worked with no limit.
 */
export const SessionClock = ({ session, ms }: { session: FocusSession; ms: number }) => (
  <p
    role="timer"
    aria-label={countsDown(session) ? words.timeLeft : words.timeWorked}
    className="text-display text-ink-soft tabular-nums"
  >
    {clockOf(secondsShown(session, ms))}
  </p>
);
