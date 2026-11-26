import {
  accents,
  historyShown,
  settingNames,
  startingSettings,
  type Accent,
  type ChapterSettings,
  type Settings,
  type SettingsChange,
  type SettingsChanged,
  type SettingsRefused,
  xpInOrderSchema,
} from '@nucleate/shared';
import { desc, eq, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { auditLog, members, settings } from './schema';

const { name, timeZone, weekStart, accent, leaderboard, xpSmall, xpMedium, xpLarge } = settings;
const asSet = { name, timeZone, weekStart, accent, leaderboard, xpSmall, xpMedium, xpLarge };
/**
 * The settings row, if a lead has changed anything yet. An accent in it that is no longer among
 * the choices reads as the one every chapter starts with: red was a choice while story 2.8 was
 * built, in demo and test chapters only, and what cannot be an accent must stop no screen.
 */
function kept(tx: Transaction) {
  const row = tx.select(asSet).from(settings).get();
  const accent = accents.find((one) => one === row?.accent) ?? startingSettings.accent;
  return row && { ...row, accent };
}

/**
 * The chapter's settings: as a lead last set them, or, while no lead has set anything, what every
 * chapter starts with, under the name the chapter was `startedAs`, which the directory holds.
 */
const settingsOf = (tx: Transaction, startedAs: string): Settings =>
  kept(tx) ?? { ...startingSettings, name: startedAs };

/** The accent the chapter's screens are drawn in. */
export const accentOf = (tx: Transaction): Accent => kept(tx)?.accent ?? startingSettings.accent;

/**
 * What a task is told with, of the chapter's settings: the XP each size earns, and the time zone
 * its due date is a day of. For every member, where the settings themselves are a lead's.
 */
export function settingsForTasks(tx: Transaction) {
  const { xpSmall, xpMedium, xpLarge, timeZone } = kept(tx) ?? startingSettings;
  return { xp: { small: xpSmall, medium: xpMedium, large: xpLarge }, timeZone };
}

/** The chapter's name as a lead last set it, and nothing while none has set anything. */
export const nameKept = (tx: Transaction): string | undefined => kept(tx)?.name;

/**
 * Whether a lead has saved a time zone: the history lists one. A chapter starts on UTC, which a
 * lead may mean too, so the first time zone a lead saves is listed whatever it is (`changeSettings`).
 */
const timeZoneSaved = (tx: Transaction): boolean =>
  tx
    .select({ id: auditLog.id })
    .from(auditLog)
    .where(sql`json_extract(${auditLog.detail}, '$.setting') = 'timeZone'`)
    .get() !== undefined;

/**
 * The settings with their history, newest first: each change under the name its member has now,
 * which a member keeps when they are paused or removed. At most the `historyShown` newest changes;
 * `older` says that there are more.
 */
export function settingsWithHistory(tx: Transaction, startedAs: string): ChapterSettings {
  const { id, detail, createdAt } = auditLog;
  // In the order the store wrote them, by its own count of its rows, and not by their time: a
  // request reads the clock before it reaches the store, so of two that cross, the one the store
  // served second may carry the earlier time. The time is kept for what a person is shown.
  const newestFirst = desc(sql`${auditLog}.rowid`);
  const rows = tx
    .select({ id, by: members.name, at: createdAt, detail })
    .from(auditLog)
    .innerJoin(members, eq(members.id, auditLog.memberId))
    .where(eq(auditLog.kind, 'setting'))
    .orderBy(newestFirst)
    .limit(historyShown + 1)
    .all();
  const history = rows
    .slice(0, historyShown)
    .map(({ at, detail: changed, ...entry }) => ({ ...entry, at: at.toISOString(), ...changed }));
  const [now, older] = [settingsOf(tx, startedAs), rows.length > historyShown];
  return { settings: now, timeZoneSaved: timeZoneSaved(tx), history, older };
}

/**
 * Changes settings, for a member whom the store has found may, and lists each setting that is no
 * longer what it was in the history, with who and when, in the same transaction. A setting set to
 * what it is changes nothing and is not listed, but for the first time zone a lead saves; the
 * answer names the settings that changed. A change that would leave a smaller task earning
 * more than a larger one is refused whole. Two leads who change settings at the same moment
 * are served one after the other: each change is made and listed, a later change to the same
 * setting from what the earlier one made it, so that nothing is replaced unseen.
 */
export function changeSettings(
  tx: Transaction,
  memberId: string,
  change: SettingsChange,
  startedAs: string,
  now: Date,
): SettingsChanged | SettingsRefused {
  const before = settingsOf(tx, startedAs);
  // A change that names a size must leave the three in order, against what the chapter has now.
  const namesASize = settingNames.some((setting) => setting.startsWith('xp') && setting in change);
  if (namesASize && !xpInOrderSchema.safeParse({ ...before, ...change }).success) {
    return { refused: 'xpOrder' };
  }
  // The first time zone a lead saves is a change though it be the zone the chapter started on.
  const firstZone = !timeZoneSaved(tx);
  const changed = settingNames.flatMap((setting) => {
    const [from, to] = [before[setting], change[setting]];
    const same = to === from && !(setting === 'timeZone' && firstZone);
    return to === undefined || same ? [] : [{ setting, from, to }];
  });
  if (changed.length > 0) {
    // The row is written once, with what the chapter had until now, and changed from then on.
    tx.insert(settings)
      .values({ id: 'chapter', ...before, updatedAt: now })
      .onConflictDoNothing()
      .run();
    tx.update(settings)
      .set({ ...change, updatedAt: now })
      .run();
    for (const detail of changed) {
      const entry = { id: crypto.randomUUID(), memberId, kind: 'setting' as const, detail };
      tx.insert(auditLog)
        .values({ ...entry, createdAt: now })
        .run();
    }
  }
  const made = changed.map(({ setting }) => setting);
  return { ...settingsWithHistory(tx, startedAs), changed: made };
}
