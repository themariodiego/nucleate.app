import {
  accents,
  displayBudget,
  settingNames,
  startingSettings,
  type Accent,
  type ChapterSettings,
  type HistoryEntry,
  type Settings,
  type SettingsChange,
  type SettingsChanged,
  type SettingsRefused,
  xpInOrderSchema,
} from '@nucleate/shared';
import { historyShown } from '@nucleate/shared/settings-history';
import { desc, eq, ne, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { keepUnchosenOffRank } from './rank';
import { auditLog, members, settings, tasks, xpLedger, type AuditDetail } from './schema';

const {
  name,
  timeZone,
  weekStart,
  accent,
  leaderboard,
  xpSmall,
  xpMedium,
  xpLarge,
  currency,
  budgetLimitMinor,
} = settings;
const asSet = {
  name,
  timeZone,
  weekStart,
  accent,
  leaderboard,
  xpSmall,
  xpMedium,
  xpLarge,
  currency,
  budgetLimitMinor,
};
/**
 * The settings row, if the chapter has one: it is written as a chapter is started, and with a
 * lead's first change in a chapter from before a chapter said its home country (answer A50) and
 * in a demo chapter. An accent in it that is no longer among the choices reads as the one every
 * chapter starts with: red was a choice while story 2.8 was built, in demo and test chapters
 * only, and what cannot be an accent must stop no screen.
 */
function kept(tx: Transaction) {
  const row = tx.select(asSet).from(settings).get();
  const accent = accents.find((one) => one === row?.accent) ?? startingSettings.accent;
  return row && { ...row, accent };
}

/**
 * The chapter's settings: as it was started with them and a lead last set them, or, for a chapter
 * with no row yet, what every chapter starts with, under the name the chapter was `startedAs`,
 * which the directory holds.
 */
export const settingsOf = (tx: Transaction, startedAs: string): Settings =>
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

/**
 * What a week is counted by (story 7.4, and the weekly board after it): the chapter's clock, the
 * day its weeks start on, and who the board lists (story 8.2).
 */
export function settingsForWeek(tx: Transaction) {
  const { timeZone, weekStart, leaderboard } = kept(tx) ?? startingSettings;
  return { timeZone, weekStart, leaderboard };
}

/** Chapter time zone and currency for the partners pipeline (stories 10.4 & 10.5). */
export function settingsForPartners(tx: Transaction) {
  const { timeZone, currency } = kept(tx) ?? startingSettings;
  return { timeZone, currency };
}

/** The chapter's name as its settings keep it, and nothing for a chapter that has no settings row yet. */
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

/** A member's name as it is now, for an entry that names one beside who made it; nobody's is empty. */
const nameOf = (tx: Transaction, memberId: string) =>
  tx.select({ name: members.name }).from(members).where(eq(members.id, memberId)).get()?.name ?? '';

/** A task's title as it is now, for an entry that names one; a task that is gone has none. */
const titleOf = (tx: Transaction, taskId: string) =>
  tx.select({ title: tasks.title }).from(tasks).where(eq(tasks.id, taskId)).get()?.title ?? '';

/** One entry of the history as it is told, by its kind: a setting's change as kept, a lead's correction of XP as the ledger holds it, or a lead's deletion of a comment with the names and the title as they are now. */
function toldEntry(
  tx: Transaction,
  entry: { id: string; by: string; at: Date; kind: string; detail: AuditDetail },
): HistoryEntry {
  const { id, by, at, kind, detail } = entry;
  const told = { id, by, at: at.toISOString() };
  if ('setting' in detail) return { ...told, ...detail };
  if ('correctionId' in detail) {
    // The ledger's own row says whose XP, how much and why: the history keeps none of it twice.
    const made = tx.select().from(xpLedger).where(eq(xpLedger.id, detail.correctionId)).get();
    if (!made) throw new Error('A listed correction is not in the ledger.');
    const { memberId, amount: xp, reason } = made;
    return { ...told, kind: 'xp-corrected', member: nameOf(tx, memberId), xp, reason };
  }
  if (kind === 'members-imported' || kind === 'events-imported') {
    if (!('count' in detail)) throw new Error('Unexpected entry in settings history.');
    return { ...told, kind, count: detail.count };
  }
  if ('slackAction' in detail) {
    return { ...told, kind: 'slack-changed', action: detail.slackAction, updates: detail.updates };
  }
  if ('accountDeleted' in detail || kind === 'account-deleted') {
    return { ...told, kind: 'account-deleted' };
  }
  if (kind === 'release-notes-sent') {
    if (!('version' in detail) || !('recipientCount' in detail)) {
      throw new Error('Unexpected entry in settings history.');
    }
    return {
      ...told,
      kind,
      version: detail.version,
      recipientCount: detail.recipientCount,
    };
  }
  if (kind === 'role-changed' && 'targetId' in detail && 'from' in detail && 'to' in detail) {
    return {
      ...told,
      kind: 'role-changed',
      member: nameOf(tx, detail.targetId),
      from: detail.from,
      to: detail.to,
    };
  }
  if (
    (kind === 'membership-paused' || kind === 'membership-resumed' || kind === 'member-removed') &&
    'targetId' in detail
  ) {
    return { ...told, kind, member: nameOf(tx, detail.targetId) };
  }
  if (
    (kind === 'invitation-sent' || kind === 'invitation-cancelled') &&
    'role' in detail &&
    'count' in detail
  ) {
    return { ...told, kind, role: detail.role, count: detail.count };
  }
  if (!('taskId' in detail)) throw new Error('Unexpected entry in settings history.');
  const task = { id: detail.taskId, title: titleOf(tx, detail.taskId) };
  return { ...told, kind: 'comment-deleted', author: nameOf(tx, detail.authorId), task };
}

/**
 * The settings with their history, newest first: each change under the name its member has now,
 * which a member keeps when they are paused or removed, and (story 3.6) each comment a lead
 * deleted that was not their own. At most the `historyShown` newest entries; `older` says that
 * there are more.
 */
export function settingsWithHistory(tx: Transaction, startedAs: string): ChapterSettings {
  const { id, kind, detail, createdAt } = auditLog;
  // In the order the store wrote them, by its own count of its rows, and not by their time: a
  // request reads the clock before it reaches the store, so of two that cross, the one the store
  // served second may carry the earlier time. The time is kept for what a person is shown.
  const newestFirst = desc(sql`${auditLog}.rowid`);
  const rows = tx
    .select({ id, by: members.name, at: createdAt, kind, detail })
    .from(auditLog)
    .innerJoin(members, eq(members.id, auditLog.memberId))
    .where(ne(kind, 'membership-removed'))
    .orderBy(newestFirst)
    .limit(historyShown + 1)
    .all();
  const history = rows.slice(0, historyShown).map((entry) => toldEntry(tx, entry));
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
  input: SettingsChange,
  startedAs: string,
  now: Date,
): SettingsChanged | SettingsRefused {
  const before = settingsOf(tx, startedAs);
  const { expectedBudgetCurrency, ...change } = input;
  if (expectedBudgetCurrency !== undefined && expectedBudgetCurrency !== before.currency)
    return { refused: 'currencyChanged' };
  if (
    change.currency &&
    change.currency !== before.currency &&
    change.budgetLimitMinor === undefined
  )
    change.budgetLimitMinor = null;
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
    if (before.leaderboard !== 'opt-out' && change.leaderboard === 'opt-out') {
      keepUnchosenOffRank(tx);
    }
    for (const item of changed) {
      // Preserve the currency of both amounts even if later settings changes relabel the chapter.
      const detail =
        item.setting === 'budgetLimitMinor'
          ? {
              ...item,
              from:
                typeof item.from === 'number'
                  ? displayBudget(item.from, before.currency)
                  : item.from,
              to:
                typeof item.to === 'number'
                  ? displayBudget(item.to, change.currency ?? before.currency)
                  : item.to,
            }
          : item;
      const entry = { id: crypto.randomUUID(), memberId, kind: 'setting' as const, detail };
      tx.insert(auditLog)
        .values({ ...entry, createdAt: now })
        .run();
    }
  }
  const made = changed.map(({ setting }) => setting);
  return { ...settingsWithHistory(tx, startedAs), changed: made };
}
