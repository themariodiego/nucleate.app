import { leaderboards, weekDays } from './settings';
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
 * and last week's, which is final.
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

/** A listed member and their XP of a week. */
export interface Score {
  member: ShownMember;
  xp: number;
}

/**
 * A week's board from the scores of the members listed on it, as `me` is shown it. A place is
 * taken by XP above nought, so a week at nought or under it, as a lead's correction can make one,
 * has none and is last nowhere. Equal XP shares a place, and the next XP takes the place after all
 * who share it; within a place, by name. The top is every place up to the tenth, and the asker's
 * neighbours follow straight on where they touch it, so that a list is never cut by a gap of none.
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
  if (!placed || mine - 1 <= top)
    return { place, shared, top: rows.slice(0, Math.max(top, mine + 2)), around: [] };
  return { place, shared, top: rows.slice(0, top), around: rows.slice(mine - 1, mine + 2) };
}
