import { focusMostMs, type Working } from '@nucleate/shared/focus';
import { and, eq, isNull, ne, type SQL } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { standing } from './focus';
import { isActive, shownMembers } from './members';
import { focusSessions, members } from './schema';

// Who is working now (story 7.3): the one place a member's session is told to anybody else while
// it goes on. What leaves here is who and on what, and never a time, since a member's focus time
// is theirs alone. A session is in the list while it counts: it has not ended, is not paused and
// its time is not up; and its member can open the chapter and has not chosen to be hidden.

/**
 * The sessions that can be in the list, each with what the one rule reads its time from: those
 * that have not ended and are not paused, of members who can open the chapter and show themselves.
 * `whose` narrows them to some members' sessions.
 */
function candidates(tx: Transaction, whose?: SQL) {
  const { memberId, label, startedAt, pausedAt, pausedMs, minutes } = focusSessions;
  return tx
    .select({ memberId, label, startedAt, pausedAt, pausedMs, minutes })
    .from(focusSessions)
    .innerJoin(members, eq(members.id, focusSessions.memberId))
    .where(
      and(
        isNull(focusSessions.endedAt),
        isNull(focusSessions.pausedAt),
        isActive,
        eq(members.showWorking, true),
        whose,
      ),
    )
    .all();
}

type Candidate = ReturnType<typeof candidates>[number];
const counts = (now: Date) => (session: Candidate) => standing(session, now).state === 'running';
/** The moment a session that counts will have counted all it can: its length, or four hours with no limit. */
const runsOutAt = ({ startedAt, pausedMs, minutes }: Candidate) =>
  startedAt.getTime() + pausedMs + focusMostMs(minutes);

/** Who else is working now, as the member who asks is told: each by name and photo, with what they work on, by name. */
export function workingNow(tx: Transaction, askerId: string, now: Date): Working {
  const sessions = candidates(tx, ne(focusSessions.memberId, askerId)).filter(counts(now));
  const shown = shownMembers(
    tx,
    sessions.map(({ memberId }) => memberId),
  );
  return sessions
    .flatMap(({ memberId, label }) => {
      const member = shown.get(memberId);
      return member ? [{ member, label }] : [];
    })
    .sort(
      (one, other) =>
        one.member.name.localeCompare(other.member.name) ||
        one.member.id.localeCompare(other.member.id),
    );
}

/** Whether a member is in the list the others are told. */
const isListed = (tx: Transaction, memberId: string, now: Date): boolean =>
  candidates(tx, eq(focusSessions.memberId, memberId)).some(counts(now));

/**
 * Makes a change to one member, and says with its answer whether the change put them in the list
 * the others are told or took them out of it: what the chapter's tabs are told by, and by nothing
 * else, so that a hidden member's session says nothing to anybody.
 */
export function relisting<Answer>(
  tx: Transaction,
  memberId: string,
  now: Date,
  change: () => Answer,
): { answer: Answer; relisted: boolean } {
  const before = isListed(tx, memberId, now);
  const answer = change();
  return { answer, relisted: isListed(tx, memberId, now) !== before };
}

/**
 * When the list next changes with nobody doing anything: the first moment after `now` at which a
 * listed session's time is up. The store wakes then, to tell its tabs.
 */
export function nextRunsOut(tx: Transaction, now: Date): Date | undefined {
  const moments = candidates(tx)
    .map(runsOutAt)
    .filter((at) => at > now.getTime());
  return moments.length > 0 ? new Date(Math.min(...moments)) : undefined;
}

/**
 * Whether a session's time is up by `now` whose member would be listed and has not ended it yet.
 * A store that has just woken asks this in place of the moment it was waiting for, which it no
 * longer knows; such a session stands until its member ends it, so the answer can be yes again
 * for a time that ran out long ago, and the tabs are then told of nothing new.
 */
export const hasRunOut = (tx: Transaction, now: Date): boolean =>
  candidates(tx).some((session) => runsOutAt(session) <= now.getTime());
