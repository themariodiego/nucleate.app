import { chapterNameSchema } from './chapter';
import { timeZoneSchema } from './dates';
import { currencies, currencyCodeSchema } from './money';
import { currencyWithoutHome, proposalLimits } from './proposals';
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
export type Leaderboard = (typeof leaderboards)[number];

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
// name the platform has for it, and a currency by a code it has; XP as a whole number within its
// bounds.
const asSet = {
  name: chapterNameSchema,
  timeZone: timeZoneSchema,
  weekStart: z.enum(weekDays),
  accent: z.enum(accents),
  leaderboard: z.enum(leaderboards),
  currency: currencyCodeSchema.refine((code) => currencies().includes(code)),
  budgetLimitMinor: z.int().min(0).max(proposalLimits.budgetMinor).nullable(),
  ...sizes,
};

/** The settings there are, in the order the settings page has them. */
export const settingNames = Object.keys(asSet) as (keyof typeof asSet)[];
export type SettingName = (typeof settingNames)[number];

/**
 * A chapter's settings, as its store answers them. The leaderboard, the XP of a task and the day
 * the week starts are kept and shown here; a task reads its XP (Epic 3), a member's own week the
 * day the week starts (story 7.4), and the weekly board will read both (Epic 8). The name, the time zone and the currency are read as they are kept: a
 * reader's platform may list fewer zones and currencies than the chapter was started or set with.
 */
export const settingsSchema = z.object({
  ...asSet,
  name: z.string(),
  timeZone: z.string(),
  currency: currencyCodeSchema,
});
export type Settings = z.infer<typeof settingsSchema>;

/**
 * What every chapter starts with, until a lead sets something else; its name is the one it was
 * started by. The leaderboard starts with everyone on it, with an opt-out, and the XP is the
 * guide's (docs/GAMIFICATION.md). The currency is the one setting that is a chapter's own from
 * the start: its home country's, and this one for a chapter that never said its home country.
 */
export const startingSettings: Omit<Settings, 'name'> = {
  currency: currencyWithoutHome,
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
  .refine((change) => settingNames.some((key) => key in change));
export type SettingsChange = z.infer<typeof settingsChangeSchema>;
