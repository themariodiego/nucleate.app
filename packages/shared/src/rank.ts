import { leaderboards, weekDays, type Leaderboard } from './settings';
import { shownMemberSchema, type ShownMember } from './tasks';
import { z } from './zod';

// Rank, the week's board of a chapter (story 8.2; docs/GAMIFICATION.md, "The weekly board"). It
// loads with its screen: values come from `@nucleate/shared/rank`.

/** How many places the top of a board shows, before the asker's own place. */
const topPlaces = 10;

/** A member on a board: their place, shared with whoever has the same XP, and their XP of the week. */
const rowSchema = z.object({ member: shownMemberSchema, place: z.int().min(1), xp: z.int() });
export type RankRow = z.infer<typeof rowSchema>;

/**
 * One week's board, as one member is told it: the week's first date, their own XP of it and
 * their place, `shared` where somebody else has the same XP; the top ten, and, where the asker's
 * place is further down, the asker with the one just above and the one just below. A member who is
 * not listed is told their own XP and nothing more.
 */
const boardSchema = z.object({
  first: z.iso.date(),
  xp: z.int(),
  place: z.int().min(1).nullable(),
  shared: z.boolean(),
  top: z.array(rowSchema),
  around: z.array(rowSchema),
});
export type Board = z.infer<typeof boardSchema>;

/**
 * What Rank tells a member: the chapter's setting and the day its weeks start on, their own
 * choice (`null` where they have made none) and whether they are listed, with this week's board
 * and last week's, each as the ledger and the chapter's settings stand when it is asked for.
 */
export const rankSchema = z.object({
  memberId: z.string().min(1),
  leaderboard: z.enum(leaderboards),
  weekStart: z.enum(weekDays),
  choice: z.boolean().nullable(),
  listed: z.boolean(),
  thisWeek: boardSchema,
  lastWeek: boardSchema,
});
export type Rank = z.infer<typeof rankSchema>;

/** A member's own choice: on Rank, or off it. */
export const rankChoiceSchema = z.object({ takingPart: z.boolean() });

/**
 * Whether a member is listed on Rank, and so is told the board: by the chapter's setting and their
 * own choice, `null` where they have made none. Everyone is listed until they leave, only who
 * joins is, or nobody. No role changes it, a lead's included: whoever is not listed is told their
 * own XP alone, and nobody is told theirs. It is no permission, as it allows nobody anything, so
 * it is Rank's rule and not `can`'s.
 */
export const listedOnRank = (leaderboard: Leaderboard, choice: boolean | null): boolean =>
  leaderboard === 'opt-out' ? choice !== false : leaderboard === 'opt-in' && choice === true;

/** A listed member and their XP of a week. */
export interface Score {
  member: ShownMember;
  xp: number;
}

/**
 * A week's board from the scores of the members listed on it, as `me` is shown it. A place is
 * taken by XP above nought, so a week at nought or under it, as a lead's correction can make one,
 * has none and is last nowhere. Equal XP shares a place, and the next XP takes the place after all
 * who share it; within a place, by name. The top is every place up to the tenth, and nobody else.
 * Where the one just below the asker is not among it, `around` holds the asker with the one just
 * above and the one just below, from the first who is not among the top: nobody is in both.
 */
export function boardOf(scores: Score[], me: string): Omit<Board, 'first' | 'xp'> {
  const ordered = scores
    .filter(({ xp }) => xp > 0)
    .sort(
      (one, other) =>
        other.xp - one.xp ||
        one.member.name.localeCompare(other.member.name) ||
        one.member.id.localeCompare(other.member.id),
    );
  const rows = ordered.map((score) => ({
    ...score,
    place: 1 + ordered.findIndex(({ xp }) => xp === score.xp),
  }));
  const mine = rows.findIndex(({ member }) => member.id === me);
  const placed = rows[mine];
  const top = rows.filter(({ place }) => place <= topPlaces).length;
  const place = placed?.place ?? null;
  const shared = rows.some(({ place, member }) => place === placed?.place && member.id !== me);
  const around = placed && mine + 1 >= top ? rows.slice(Math.max(top, mine - 1), mine + 2) : [];
  return { place, shared, top: rows.slice(0, top), around };
}
