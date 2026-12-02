import { chapterNameSchema } from './chapter';
import { timeZoneSchema } from './dates';
import { proposalLimits, startingCurrency } from './proposals';
import { z } from './zod';

/** The days a chapter's week can start on, Monday first. */
export const weekDays = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

/**
 * The accents a chapter chooses from: the brand green and three colours of the Nucleate palette.
 * An accent is a colour of small details, such as people's initials. Red is not among them: it is
 * the colour of an error. An accent is named, never given as a colour: the web app's tokens say
 * what each is.
 */
export const accents = ['green', 'blue', 'purple', 'yellow'] as const;
export type Accent = (typeof accents)[number];

/** How the leaderboard works: everyone is listed and may opt out, only who opts in is, or there is none. */
export const leaderboards = ['opt-out', 'opt-in', 'off'] as const;

/** The least and the most XP a finished task of one size can be worth. */
export const xpLimits = { least: 1, most: 1000 } as const;
const xp = z.int().min(xpLimits.least).max(xpLimits.most);

const sizes = { xpSmall: xp, xpMedium: xp, xpLarge: xp };

/**
 * The XP of the three sizes, held in order: a small task earns no more than a medium one, and a
 * medium one no more than a large one. Equal is in order. Of two sizes out of order, the larger is
 * the one named wrong: it earns too little. The one rule for it: the settings page holds what a
 * lead typed to it over what the chapter has, and the chapter's store what a change would leave.
 */
export const xpInOrderSchema = z
  .object(sizes)
  .refine(({ xpSmall, xpMedium }) => xpSmall <= xpMedium, { path: ['xpMedium'] })
  .refine(({ xpMedium, xpLarge }) => xpMedium <= xpLarge, { path: ['xpLarge'] });

// Each setting as a lead may set it. A name by the rules a chapter is started by; a time zone by a
// name the platform has for it; XP as a whole number within its bounds.
const asSet = {
  name: chapterNameSchema,
  timeZone: timeZoneSchema,
  weekStart: z.enum(weekDays),
  accent: z.enum(accents),
  leaderboard: z.enum(leaderboards),
  currency: z.string().refine((code) => Intl.supportedValuesOf('currency').includes(code)),
  budgetLimitMinor: z.int().min(0).max(proposalLimits.budgetMinor).nullable(),
  ...sizes,
};

/** The settings there are, in the order the settings page has them. */
export const settingNames = Object.keys(asSet) as (keyof typeof asSet)[];
export type SettingName = (typeof settingNames)[number];

/**
 * A chapter's settings, as its store answers them. The leaderboard, the XP of a task and the day
 * the week starts are kept and shown here; what reads them arrives with tasks, XP and the weekly
 * board (Epics 3 and 8).
 */
export const settingsSchema = z.object({ ...asSet, name: z.string(), timeZone: z.string() });
export type Settings = z.infer<typeof settingsSchema>;

/**
 * What every chapter starts with, until a lead sets something else; its name is the one it was
 * started by. The leaderboard starts with everyone on it, with an opt-out, and the XP is the
 * guide's (docs/GAMIFICATION.md).
 */
export const startingSettings: Omit<Settings, 'name'> = {
  currency: startingCurrency,
  budgetLimitMinor: null,
  timeZone: 'UTC',
  weekStart: 'monday',
  accent: 'green',
  leaderboard: 'opt-out',
  xpSmall: 10,
  xpMedium: 25,
  xpLarge: 50,
};

/**
 * What a lead changes: one setting or several, and nothing else. Who changed it and when is never
 * a part of it: the server says both.
 */
export const settingsChangeSchema = z
  .strictObject(asSet)
  .partial()
  .extend({ expectedBudgetCurrency: z.string().optional() })
  .refine((change) => Object.keys(change).some((k) => k !== 'expectedBudgetCurrency'));
export type SettingsChange = z.infer<typeof settingsChangeSchema>;

const value = z.union([z.string(), z.number(), z.null()]);

/**
 * One change of one setting, as the history lists it: who made it, by the name they have in the
 * chapter now, when, and what the setting was before and after.
 */
export const settingChangedSchema = z.object({
  id: z.string(),
  by: z.string(),
  at: z.iso.datetime(),
  setting: z.keyof(settingsSchema),
  from: value,
  to: value,
});
export type SettingChanged = z.infer<typeof settingChangedSchema>;

/**
 * A comment a lead deleted that was not their own (story 3.6, answer A40), as the history lists
 * it: who deleted it, whose it was, by the name they have in the chapter now, and on which task,
 * as it is titled now. The words themselves are gone with the comment.
 */
export const commentDeletedSchema = z.object({
  id: z.string(),
  by: z.string(),
  at: z.iso.datetime(),
  kind: z.literal('comment-deleted'),
  author: z.string(),
  task: z.object({ id: z.string(), title: z.string() }),
});
export type CommentDeleted = z.infer<typeof commentDeletedSchema>;

/** One entry of the chapter's history: a setting changed, or a comment a lead deleted. */
export const historyEntrySchema = z.union([settingChangedSchema, commentDeletedSchema]);
export type HistoryEntry = z.infer<typeof historyEntrySchema>;

/** Why a change of settings was not made: it would leave the XP of the three sizes out of order. */
export const settingsRefusedSchema = z.object({ refused: z.enum(['xpOrder', 'currencyChanged']) });
export type SettingsRefused = z.infer<typeof settingsRefusedSchema>;

/** How many changes the history answers at most: the newest. */
export const historyShown = 100;

/**
 * A chapter's settings with their history, newest first, for a lead. `older` says that changes
 * older than those listed are kept. `timeZoneSaved` says whether a lead has saved a time zone:
 * until one has, the chapter is on the zone it starts with, and the settings page offers the
 * lead's own.
 */
export const chapterSettingsSchema = z.object({
  settings: settingsSchema,
  timeZoneSaved: z.boolean(),
  history: z.array(historyEntrySchema),
  older: z.boolean(),
});
export type ChapterSettings = z.infer<typeof chapterSettingsSchema>;

/**
 * What a change answers: the settings with their history as they are then, and which settings
 * this change changed. None is the answer to a change that asked for what was so already, as a
 * page that is behind asks for what another lead has set meanwhile.
 */
export const settingsChangedSchema = chapterSettingsSchema.extend({
  changed: z.array(z.keyof(settingsSchema)),
});
export type SettingsChanged = z.infer<typeof settingsChangedSchema>;
