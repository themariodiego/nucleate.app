import {
  parseBudget,
  settingNames,
  settingsChangeSchema,
  xpInOrderSchema,
  type SettingName,
  type Settings,
  type SettingsChange,
} from '@nucleate/shared';

/** The settings that are the XP of a task, by its size. */
export const sizes = ['xpSmall', 'xpMedium', 'xpLarge'] as const;
const isSize = (setting: string) => sizes.some((size) => size === setting);

/** What a lead typed or chose and has not saved, as the controls hold it. */
export type Typed = Partial<Record<SettingName, string>>;

/** Why what stands in a control cannot be the setting: no name, no XP, or less XP than a smaller task earns. */
export type Wrong = Partial<Record<SettingName, 'name' | 'xp' | 'order' | 'budget'>>;

// XP is a whole number written in digits, and anything else no number at all.
const carried = (typed: Typed, kept: Settings): [string, string | number | null][] =>
  Object.entries(typed).map(([setting, value]) => {
    if (setting === 'budgetLimitMinor')
      return [setting, value.trim() ? parseBudget(value, typed.currency ?? kept.currency) : null];
    const digits = /^\d+$/.test(value.trim()) ? Number(value) : Number.NaN;
    return [setting, isSize(setting) ? digits : value];
  });

/** Whether what is held for a setting is not what the chapter keeps, or is what no lead has saved yet. */
const differsFrom =
  (kept: Settings, fresh: Typed) =>
  ([setting, value]: [string, unknown]) =>
    setting in fresh || value !== kept[setting as SettingName];

/** The settings a failed reading names, each with what is wrong with it. */
const wrongIn = (
  { issues }: { issues: { path: PropertyKey[] }[] },
  why: (setting: SettingName) => Wrong[SettingName],
): Wrong =>
  Object.fromEntries(
    settingNames
      .filter((setting) => issues.some(({ path: [part] }) => part === setting))
      .map((setting) => [setting, why(setting)]),
  );

/**
 * Reads what a lead's form holds as a change to what the chapter keeps: only the settings that
 * differ, so that a save never puts back what another lead changed meanwhile, and none at all
 * when nothing differs. Or, where something that differs cannot be a setting, what is wrong with
 * each: by the schema the server reads a change by, and then, for a change that names a size, by
 * the order of the three sizes, what was typed over what is kept, as the chapter's store holds it.
 *
 * `fresh` is what the form holds that no lead has saved yet: this device's time zone, offered
 * until a zone is saved. It is sent whatever it is, the zone the chapter started on too, unless
 * the lead chose another.
 */
export function changeFrom(
  typed: Typed,
  kept: Settings,
  fresh: Typed = {},
): { change: SettingsChange } | { wrong: Wrong } {
  // What a control holds as the chapter keeps it is no change, and is not read as one: a chapter
  // keeps its home country's currency and the time zone it was set to though this browser lists
  // neither, and the menus offer both, so a lead can choose another and then the kept one again.
  const held = carried({ ...fresh, ...typed }, kept).filter(differsFrom(kept, fresh));
  if (held.length === 0) return { change: {} };
  const asked = settingsChangeSchema.safeParse(Object.fromEntries(held));
  if (!asked.success) {
    return {
      wrong: wrongIn(asked.error, (setting) =>
        setting === 'budgetLimitMinor' ? 'budget' : setting === 'name' ? 'name' : 'xp',
      ),
    };
  }
  const inOrder = xpInOrderSchema.safeParse({ ...kept, ...asked.data });
  if (!inOrder.success && sizes.some((size) => size in asked.data)) {
    return { wrong: wrongIn(inOrder.error, () => 'order') };
  }
  // And again as the schema reads it: a name without its outer spaces can be the name kept.
  const differing = Object.entries(asked.data).filter(differsFrom(kept, fresh));
  const change: SettingsChange = Object.fromEntries(differing);
  if ('budgetLimitMinor' in change || 'currency' in change) {
    change.expectedBudgetCurrency = kept.currency;
    // A change of currency clears the limit unless one is said with it: the one the field holds
    // is said, though it is the number kept.
    if (change.currency && 'budgetLimitMinor' in typed && !('budgetLimitMinor' in change))
      change.budgetLimitMinor = kept.budgetLimitMinor;
  }
  return { change };
}

/**
 * The settings whose controls hold what is not saved, in the order of the page: what differs from
 * what the chapter keeps, what cannot be the setting at all, and what no lead has saved yet
 * (`fresh`). A name is compared without its outer spaces, as it would be kept.
 */
export function unsavedIn(typed: Typed, kept: Settings, fresh: Typed = {}): SettingName[] {
  const held = new Map(carried({ ...fresh, ...typed }, kept));
  return settingNames.filter((setting) => {
    const value = held.get(setting);
    const asKept = typeof value === 'string' ? value.trim() : value;
    return value !== undefined && (setting in fresh || asKept !== kept[setting]);
  });
}
