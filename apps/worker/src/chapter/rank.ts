import { rankedXpKinds, weekDays, weekOf } from '@nucleate/shared';
import { boardOf, listedOnRank, type Board, type Rank } from '@nucleate/shared/rank';
import { and, eq, gte, inArray, lt, ne, sum } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive, shownMembers } from './members';
import { members, rankChoices, xpLedger } from './schema';
import { seasonsOf, stateOf } from './seasons';
import { settingsForWeek } from './settings';

// Rank, the week's board (story 8.2; docs/GAMIFICATION.md). A week is the chapter's, as "My week"
// counts it: from the day its weeks start on, by its own clock. A member's XP of a week is what
// their ledger holds of it of the kinds Rank counts (`rankedXpKinds`), which focus time is not: a
// week's public figure minus the awards anybody can add up would otherwise tell a member's focus
// time, which is theirs alone (docs/SECURITY_PRIVACY.md, section 4; question Q113). The same sum
// tells a reader a member's corrections of the week, which Q113 puts to the product owner. Every
// member is told the same figure for everybody, themselves included. A season's board (story 8.4)
// is read the same way between its two moments, by the same rules of who is listed.

/** Each member's XP from `from` until `until`, of the kinds Rank counts, by their id. */
export function xpBetween(tx: Transaction, from: Date, until: Date): Map<string, number> {
  const rows = tx
    .select({ memberId: xpLedger.memberId, xp: sum(xpLedger.amount) })
    .from(xpLedger)
    .where(
      and(
        gte(xpLedger.createdAt, from),
        lt(xpLedger.createdAt, until),
        inArray(xpLedger.kind, rankedXpKinds),
      ),
    )
    .groupBy(xpLedger.memberId)
    .all();
  return new Map(rows.map(({ memberId, xp }) => [memberId, Number(xp ?? 0)]));
}

/**
 * Rank as one member is told it: this week's board and last week's, as the ledger and the
 * chapter's settings stand now, and each season's between its own moments. Listed are the
 * chapter's members who can open it and have said their name, where the chapter's setting and
 * their own choice say so (`listedOnRank`). Whoever is not listed is told their own XP of each
 * week, and nobody else's.
 */
export function rankFor(tx: Transaction, memberId: string, now: Date): Rank {
  const { timeZone, weekStart, leaderboard } = settingsForWeek(tx);
  const people = tx
    .select({ id: members.id, takingPart: rankChoices.takingPart })
    .from(members)
    .leftJoin(rankChoices, eq(rankChoices.memberId, members.id))
    .where(and(isActive, ne(members.name, '')))
    .all();
  const listed = people
    .filter(({ takingPart }) => listedOnRank(leaderboard, takingPart))
    .map(({ id }) => id);
  const choice = people.find(({ id }) => id === memberId)?.takingPart ?? null;
  const shown = shownMembers(tx, listed);
  const startsAfterMonday = weekDays.indexOf(weekStart);
  const thisWeek = weekOf(now, timeZone, startsAfterMonday);
  const lastWeek = weekOf(new Date(thisWeek.from.getTime() - 1), timeZone, startsAfterMonday);
  const isListed = listed.includes(memberId);

  const boardBetween = (first: string, from: Date, until: Date): Board => {
    const xp = xpBetween(tx, from, until);
    const own = { first, xp: xp.get(memberId) ?? 0 };
    if (!isListed) return { ...own, place: null, shared: false, top: [], around: [] };
    const scores = [...shown.values()].map((member) => ({ member, xp: xp.get(member.id) ?? 0 }));
    return { ...own, ...boardOf(scores, memberId) };
  };
  const seasons = seasonsOf(tx).map((season) => ({
    ...boardBetween(season.firstDay, season.startsAt, season.endsAt),
    ...{ id: season.id, name: season.name, last: season.lastDay },
    state: stateOf(season, now),
  }));
  return {
    memberId,
    leaderboard,
    weekStart,
    timeZone,
    choice,
    listed: isListed,
    thisWeek: boardBetween(thisWeek.first, thisWeek.from, thisWeek.until),
    lastWeek: boardBetween(lastWeek.first, lastWeek.from, lastWeek.until),
    seasons,
  };
}

/** A member's own choice: on Rank, or off it. Answers Rank as they are told it after it. */
export function chooseRank(tx: Transaction, memberId: string, takingPart: boolean, now: Date) {
  tx.insert(rankChoices)
    .values({ memberId, takingPart })
    .onConflictDoUpdate({ target: rankChoices.memberId, set: { takingPart } })
    .run();
  return rankFor(tx, memberId, now);
}

/**
 * Persists `takingPart = false` for every chapter member who has not yet recorded an explicit Rank
 * choice (`null`), so switching `leaderboard` from `opt-in` or `off` to `opt-out` never silently
 * exposes members who previously saw "Leave me off" on current or past season boards (Epic 8 M1).
 */
export function keepUnchosenOffRank(tx: Transaction): void {
  const everyone = tx.select({ id: members.id }).from(members).all();
  for (const { id } of everyone) {
    tx.insert(rankChoices)
      .values({ memberId: id, takingPart: false })
      .onConflictDoNothing()
      .run();
  }
}

/**
 * Records `takingPart = false` for a removed member so re-inviting them later under the same
 * chapter member row never silently re-lists them on current or past Rank boards (Epic 8 M1).
 */
export function keepMemberOffRank(tx: Transaction, memberId: string): void {
  tx.insert(rankChoices)
    .values({ memberId, takingPart: false })
    .onConflictDoUpdate({ target: rankChoices.memberId, set: { takingPart: false } })
    .run();
}
