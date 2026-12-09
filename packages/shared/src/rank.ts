import { addDays } from './dates';
import { leaderboards, weekDays, type Leaderboard } from './settings';
import { shownMemberSchema, type ShownMember } from './tasks';
import { oneLine } from './teams';
import { z } from './zod';

// Rank, the week's board of a chapter (story 8.2; docs/GAMIFICATION.md, "The weekly board"), and
// its seasons (story 8.4). It loads with its screen: values come from `@nucleate/shared/rank`.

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

/** Where a season stands: its first day not come yet, running, or ended, by its last day or a lead. */
export const seasonStates = ['coming', 'running', 'ended'] as const;

/**
 * A season's board (story 8.4), told as a week's is, from its first day to its last, with its id,
 * its name and where it stands. An ended season's board is final: what it counts never changes.
 */
const seasonSchema = boardSchema.extend({
  id: z.string().min(1),
  name: z.string(),
  last: z.iso.date(),
  state: z.enum(seasonStates),
});
export type Season = z.infer<typeof seasonSchema>;

/**
 * What Rank tells a member: the chapter's setting, the day its weeks start on and its time zone,
 * their own choice (`null` where they have made none) and whether they are listed, with this
 * week's board and last week's, each as the ledger and the chapter's settings stand when it is
 * asked for, and every season's, newest first.
 */
export const rankSchema = z.object({
  memberId: z.string().min(1),
  leaderboard: z.enum(leaderboards),
  weekStart: z.enum(weekDays),
  timeZone: z.string().min(1),
  choice: z.boolean().nullable(),
  listed: z.boolean(),
  thisWeek: boardSchema,
  lastWeek: boardSchema,
  seasons: z.array(seasonSchema),
});
export type Rank = z.infer<typeof rankSchema>;

/** A member's own choice: on Rank, or off it. */
export const rankChoiceSchema = z.object({ takingPart: z.boolean() });

/** A season's name is one line of this many letters at most, and a season this many days at most. */
export const seasonLimits = { name: 40, days: 366 } as const;

/** A season's two days, each a date the calendar has. */
const seasonDays = z.object({ first: z.iso.date(), last: z.iso.date() });
const readable = ({ value }: { value: unknown }) => seasonDays.safeParse(value).success;

/**
 * What a lead sends to start a season (story 8.4): the id their page made, so that one sent twice
 * is one season; its name; and its first and last days on the chapter's calendar, in order and a
 * year at most. A season ends where the day after its last begins, so that day must be one the
 * calendar has too. The days' order is asked only of two readable days: an empty one is said
 * under its own field alone. Whether the first day has passed is the chapter's clock's, which the
 * server asks.
 */
export const newSeasonSchema = z
  .strictObject({
    id: z.uuid(),
    name: oneLine(seasonLimits.name),
    ...seasonDays.shape,
  })
  .refine(({ first, last }) => first <= last, { path: ['last'], message: 'order', when: readable })
  .refine(
    // Counted back from the last day, which no calendar runs out of, as forward from 9999 would.
    ({ first, last }) => first >= addDays(last, 1 - seasonLimits.days) && last < '9999-12-31',
    { path: ['last'], message: 'long', when: readable },
  );
export type NewSeason = z.infer<typeof newSeasonSchema>;

/**
 * Why a season was not started: one is on already, its first day has passed by the chapter's
 * clock, or one was started under its id with other words.
 */
export const seasonRefusedSchema = z.object({ refused: z.enum(['running', 'past', 'changed']) });
export type SeasonRefusal = z.infer<typeof seasonRefusedSchema>['refused'];

/**
 * A season as a lead's page keeps it while it is written, through a reload, with the id it is sent
 * under. A first day not chosen yet is the chapter's today, whenever the page is read.
 */
export const seasonDraftSchema = z.object({
  submissionId: z.uuid(),
  name: z.string(),
  first: z.string().optional(),
  last: z.string(),
});
export type SeasonDraft = z.infer<typeof seasonDraftSchema>;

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
