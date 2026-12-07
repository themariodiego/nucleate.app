import {
  accents,
  budgetFractionDigits,
  chapterNameMost,
  currencies,
  deviceTimeZone,
  isTimeZone,
  settingNames,
  startingSettings,
  timeZoneLabel,
  timeZones,
  xpLimits,
  type Accent,
  type SettingName,
  type Settings,
  type SettingsChange,
} from '@nucleate/shared';
import { useId, useMemo, useRef, useState, type SubmitEvent } from 'react';
import { settingsWords as words, text } from '../text';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { ColourChoice } from '../ui/colour-choice';
import { Field } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { changeFrom, sizes, unsavedIn, type Typed, type Wrong } from './change';

const and = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** A time zone as the menu and the history name it; one this browser does not know, as it is written. */
export const zoneWords = (zone: string) => (isTimeZone(zone) ? timeZoneLabel(zone) : zone);

// Each accent's own colour, whatever the chapter's accent is: the palette's tokens.
const fills: Record<Accent, string> = {
  green: 'bg-green',
  blue: 'bg-blue',
  purple: 'bg-purple',
  yellow: 'bg-yellow',
};
/** The accents a lead chooses from, each with its name and its colour. */
const accentChoices = Object.fromEntries(
  accents.map((accent) => [accent, { name: words.accents[accent], fill: fills[accent] }]),
) as Record<Accent, { name: string; fill: string }>;

/** What is said under a field whose setting cannot be saved as it stands. */
function saysWhy(setting: SettingName, why: Wrong[SettingName], currency: string) {
  if (why === 'budget')
    return text.proposals.budgetPrecision(currency, budgetFractionDigits(currency));
  if (why === 'name') return words.noName;
  const ofTheOrder = why === 'order' && (setting === 'xpMedium' || setting === 'xpLarge');
  return ofTheOrder ? words.xpOrder[setting] : words.notXp(xpLimits.least, xpLimits.most);
}

/**
 * A chapter's settings, which a lead changes and saves with one button. Only what was changed is
 * sent, so that a lead who changes one setting never puts back another that a second lead changed
 * meanwhile. What cannot be a name or an XP is said under its field and nothing is sent; what is
 * typed stays whatever the server answers, until it is saved.
 */
export function SettingsForm({
  covered,
  kept,
  zoneSaved,
  save,
}: {
  covered: boolean;
  kept: Settings;
  /** Whether a lead has saved a time zone. Until one has, the form holds this device's, not saved. */
  zoneSaved: boolean;
  /**
   * Asks the server for the change, or, for a change of nothing, what it keeps now; says how it
   * went, and answers whether what the form holds is what the server keeps.
   */
  save: (change: SettingsChange) => Promise<boolean>;
}) {
  // What the lead typed or chose and has not saved, as the controls hold it; the rest is as kept.
  const [input, setInput] = useState<{ values: Typed; currencyChoice: number }>({
    values: {},
    currencyChoice: 0,
  });
  const typed = input.values;
  // What is wrong with a setting as it stands in its control, in the words under its field.
  const [wrong, setWrong] = useState<Partial<Record<SettingName, string>>>({});
  const [previousCurrency, setPreviousCurrency] = useState(kept.currency);
  const [submittedBudget, setSubmittedBudget] = useState<{
    currency?: string | undefined;
    choice: number;
  }>({ choice: 0 });
  if (previousCurrency !== kept.currency) {
    setPreviousCurrency(kept.currency);
    // An unexpected chapter currency invalidates entries in the old unit. A choice made
    // after the request owns its own denomination and amount, regardless of this reply.
    if (
      kept.currency !== submittedBudget.currency &&
      input.currencyChoice === submittedBudget.choice
    ) {
      const values = { ...typed };
      delete values.currency;
      delete values.budgetLimitMinor;
      setInput({ ...input, values });
      setWrong((previous) => {
        const remaining = { ...previous };
        delete remaining.budgetLimitMinor;
        return remaining;
      });
    }
  }
  const [tries, setTries] = useState(0);
  const [saving, setSaving] = useState(false);
  const underWay = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const [xpLabel, xpNote] = [useId(), useId()];
  const device = deviceTimeZone();
  const fresh: Typed = zoneSaved || !isTimeZone(device) ? {} : { timeZone: device };
  const amount =
    kept.budgetLimitMinor === null
      ? ''
      : String(kept.budgetLimitMinor / 10 ** budgetFractionDigits(kept.currency));
  const control = (setting: SettingName) => ({
    name: setting,
    value:
      typed[setting] ??
      fresh[setting] ??
      (setting === 'budgetLimitMinor' ? amount : String(kept[setting])),
    onChange: (to: string | { target: { value: string } }) => {
      const value = typeof to === 'string' ? to : to.target.value;
      setInput((before) => ({
        currencyChoice: setting === 'currency' ? before.currencyChoice + 1 : before.currencyChoice,
        values: {
          ...before.values,
          ...(setting === 'currency' && { budgetLimitMinor: '' }),
          [setting]: value,
        },
      }));
      // What was said of this setting was said of what stood here before.
      setWrong((before) => ({ ...before, [setting]: undefined }));
    },
  });
  // The menu holds this device's zone, which no lead has saved: until the lead chooses another.
  const offersDevice = fresh.timeZone !== undefined && control('timeZone').value === device;
  const unsaved = unsavedIn(typed, kept, fresh);
  const zones = useMemo((): Record<string, string> => {
    // This device's zone and UTC first: among four hundred places, the two a lead most likely
    // means. Then every place by the words it is read in, so that typing its first letters finds it.
    const first = [...new Set([device, startingSettings.timeZone])].filter(isTimeZone);
    const rest = timeZones(kept.timeZone).filter((zone) => !first.includes(zone));
    const named = (zone: string): [string, string] => [zone, zoneWords(zone)];
    const byWords = ([, one]: [string, string], [, other]: [string, string]) =>
      one.localeCompare(other);
    return Object.fromEntries([...first.map(named), ...rest.map(named).sort(byWords)]);
  }, [device, kept.timeZone]);

  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (underWay.current) return;
    setTries(tries + 1);
    const read = changeFrom(typed, kept, fresh);
    if ('wrong' in read) {
      const found = settingNames.filter((setting) => read.wrong[setting]);
      const sentences = found.map((setting): [SettingName, string] => [
        setting,
        saysWhy(setting, read.wrong[setting], typed.currency ?? kept.currency),
      ]);
      setWrong(Object.fromEntries(sentences));
      const first = form.current?.elements.namedItem(found[0] ?? '');
      if (first instanceof HTMLElement) first.focus();
      return;
    }
    setWrong({});
    underWay.current = true;
    setSaving(true);
    setSubmittedBudget({ currency: read.change.currency, choice: input.currencyChoice });
    void save(read.change)
      .then((saved) => {
        // The controls show what is kept from here on: a name without its outer spaces.
        if (saved)
          setInput((current) => ({
            ...current,
            values: Object.fromEntries(
              Object.entries(current.values).filter(
                ([key, value]) =>
                  typed[key as SettingName] !== value ||
                  ((key === 'currency' || key === 'budgetLimitMinor') &&
                    current.currencyChoice !== input.currencyChoice),
              ),
            ),
          }));
      })
      .finally(() => {
        underWay.current = false;
        setSaving(false);
      });
  };
  if (covered) return null;
  return (
    <form
      ref={form}
      data-member-form
      aria-label={text.settings.title}
      noValidate
      onSubmit={submit}
      className="grid grid-cols-1 gap-24"
    >
      <Field
        label={words.name}
        hint={words.nameHint(chapterNameMost)}
        error={wrong.name}
        errorNumber={tries}
        maxLength={chapterNameMost}
        autoComplete="off"
        steady
        {...control('name')}
      />
      <Choice
        label={words.timeZone}
        hint={offersDevice ? words.timeZoneNotSaved : words.timeZoneHint}
        steady
        options={zones}
        {...control('timeZone')}
      />
      <Choice
        label={words.weekStart}
        hint={words.weekStartHint}
        options={words.days}
        {...control('weekStart')}
      />
      <ColourChoice
        label={words.accent}
        hint={words.accentHint}
        options={accentChoices}
        {...control('accent')}
      />
      <Choice
        label={words.leaderboard}
        hint={words.leaderboardHint}
        options={words.leaderboards}
        {...control('leaderboard')}
      />
      <Choice
        label={words.currency}
        options={Object.fromEntries(currencies(kept.currency).map((code) => [code, code]))}
        {...control('currency')}
      />
      <Field
        label={words.budgetLimit(typed.currency ?? kept.currency)}
        hint={words.budgetHint}
        error={wrong.budgetLimitMinor}
        errorNumber={tries}
        inputMode="decimal"
        {...control('budgetLimitMinor')}
      />
      <div
        role="group"
        aria-labelledby={xpLabel}
        aria-describedby={xpNote}
        className="grid grid-cols-1 gap-16"
      >
        <div className="grid grid-cols-1 gap-4">
          <p id={xpLabel}>{words.xp}</p>
          <p id={xpNote} className="text-body-sm text-ink-soft">
            {words.xpHint(xpLimits.least, xpLimits.most)}
          </p>
        </div>
        {sizes.map((size) => (
          <Field
            key={size}
            label={words.sizes[size]}
            error={wrong[size]}
            errorNumber={tries}
            inputMode="numeric"
            autoComplete="off"
            {...control(size)}
          />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-8">
        {/* What a save would send, named, so that a chosen pill or a typed name is not taken for
            saved. The room of two lines is kept, so that the button under it stays where it is. */}
        <p
          role="status"
          className={`min-h-two-lines text-body-sm ${unsaved.length > 0 ? '' : 'text-ink-soft'}`}
        >
          {unsaved.length > 0
            ? words.notSavedYet(and.format(unsaved.map((setting) => words.what[setting])))
            : words.allSaved}
        </p>
        {/* One press for each gesture: a second click would ask again, and say so. */}
        <Button type="submit" name="save" loading={saving} {...oncePerGesture()}>
          {words.save}
        </Button>
      </div>
    </form>
  );
}
