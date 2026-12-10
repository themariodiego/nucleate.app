import { addDays, dateIn, firstInstantOfDate } from '@nucleate/shared';
import type { NewSeason, Season, SeasonRefusal } from '@nucleate/shared/rank';
import { desc, eq, gt } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { seasons } from './schema';
import { settingsForWeek } from './settings';

// A season of Rank (story 8.4; docs/GAMIFICATION.md, "Seasons"), started and ended by a lead, by
// the one permissions function, which the store asks before any of these.

const later = (one: Date, other: Date) => (one > other ? one : other);

/** Where a season stands at a moment: its first moment to come, running, or ended. */
export const stateOf = (
  { startsAt, endsAt }: { startsAt: Date; endsAt: Date },
  now: Date,
): Season['state'] => (endsAt <= now ? 'ended' : startsAt > now ? 'coming' : 'running');

/** Every season of the chapter, newest first. */
export const seasonsOf = (tx: Transaction) =>
  tx.select().from(seasons).orderBy(desc(seasons.startsAt), desc(seasons.createdAt)).all();

/**
 * Starts a season under the id the lead's page made. One season at a time: none starts while
 * another has not ended, so no two count the same moment. Its first day is today or later by the
 * chapter's clock, and it counts from that day's first moment, or from now where that is later,
 * so that a season started on the day another ended starts at nought. Sent twice, it is the one
 * season: the same words answer nothing more, other words are refused (`changed`).
 */
export function startSeason(
  tx: Transaction,
  asked: NewSeason,
  now: Date,
): { refused: SeasonRefusal } | undefined {
  const made = tx.select().from(seasons).where(eq(seasons.id, asked.id)).get();
  if (made) {
    const same =
      [made.name, made.firstDay, made.lastDay].join() ===
      [asked.name, asked.first, asked.last].join();
    return same ? undefined : { refused: 'changed' };
  }
  const { timeZone } = settingsForWeek(tx);
  if (asked.first < dateIn(now, timeZone)) return { refused: 'past' };
  if (tx.select().from(seasons).where(gt(seasons.endsAt, now)).get()) return { refused: 'running' };
  tx.insert(seasons)
    .values({
      id: asked.id,
      name: asked.name,
      firstDay: asked.first,
      lastDay: asked.last,
      startsAt: later(firstInstantOfDate(asked.first, timeZone), now),
      endsAt: firstInstantOfDate(addDays(asked.last, 1), timeZone),
      createdAt: now,
    })
    .run();
  return undefined;
}

/**
 * Ends a season now, before its last day: from now it counts nothing more, and its last day is
 * today, or its first day where a change of time zone puts today before it. One that had not begun ends now too, having counted nothing: its two moments are now, and
 * its two days today, so that it never reads as a day to come that is final. A season that has
 * ended already is left as it is, so ending one twice is ending it once. Whether there was one.
 */
export function endSeason(tx: Transaction, id: string, now: Date): boolean {
  const season = tx.select().from(seasons).where(eq(seasons.id, id)).get();
  if (!season) return false;
  if (season.endsAt <= now) return true;
  const today = dateIn(now, settingsForWeek(tx).timeZone);
  const begun = season.startsAt <= now;
  const firstDay = begun ? season.firstDay : today;
  tx.update(seasons)
    .set({
      startsAt: begun ? season.startsAt : now,
      endsAt: now,
      firstDay,
      // A time zone changed since it began can put today before its first day: it ran that day.
      lastDay: today < firstDay ? firstDay : today,
    })
    .where(eq(seasons.id, id))
    .run();
  return true;
}
