import {
  accents,
  chapterNameMost,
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
import { Check } from 'lucide-react';
import { useId, useMemo, useRef, useState, type SubmitEvent } from 'react';
import { text } from '../text';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { Field } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { changeFrom, sizes, unsavedIn, type Typed, type Wrong } from './change';

const and = new Intl.ListFormat('en-GB', { type: 'conjunction' });

const words = text.settings;

/** A time zone as the menu and the history name it; one this browser does not know, as it is written. */
export const zoneWords = (zone: string) => (isTimeZone(zone) ? timeZoneLabel(zone) : zone);

// Each accent's own colour, whatever the chapter's accent is: the palette's tokens.
const swatches: Record<Accent, string> = {
  green: 'bg-green',
  blue: 'bg-blue',
  purple: 'bg-purple',
  yellow: 'bg-yellow',
};
// A pill like a chip: white with an edge, and black when it is the one chosen. The radio button in
// it is the browser's own, drawn nowhere, so the keyboard's ring is the pill's.
const pill =
  'group relative inline-flex h-control-dense cursor-pointer items-center gap-8 rounded-control border border-line-strong bg-surface px-16 text-body-sm ease-brand select-none hover:bg-line has-[:checked]:border-transparent has-[:checked]:bg-ink has-[:checked]:text-surface has-[:checked]:hover:bg-ink-hover has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink has-[:focus-visible]:outline-solid motion-safe:transition motion-safe:duration-fast';

/** What is said under a field whose setting cannot be saved as it stands. */
function saysWhy(setting: SettingName, why: Wrong[SettingName]) {
  if (why === 'name') return words.noName;
  const ofTheOrder = why === 'order' && (setting === 'xpMedium' || setting === 'xpLarge');
  return ofTheOrder ? words.xpOrder[setting] : words.notXp(xpLimits.least, xpLimits.most);
}

/** The chapter's accent, one of four from the palette: each by its colour and its name. */
function AccentChoice({ value, onChange }: { value: string; onChange: (accent: Accent) => void }) {
  const [label, note] = [useId(), useId()];
  return (
    <div className="grid grid-cols-1 gap-8">
      <p id={label} className="text-body-sm">
        {words.accent}
      </p>
      <div
        role="radiogroup"
        aria-labelledby={label}
        aria-describedby={note}
        className="flex flex-wrap gap-8"
      >
        {accents.map((accent) => (
          <label key={accent} className={pill}>
            <input
              type="radio"
              name="accent"
              value={accent}
              checked={value === accent}
              onChange={() => {
                onChange(accent);
              }}
              className="sr-only"
            />
            {/* The chosen one's disc carries a tick, a mark that is no colour: a theme that takes
                the fills away, the pill's black and the disc's colour with it, leaves the tick. */}
            <span
              aria-hidden
              className={`flex size-16 items-center justify-center rounded-control text-ink ${swatches[accent]}`}
            >
              <Check className="hidden size-12 group-has-[:checked]:block" strokeWidth={3} />
            </span>
            {words.accents[accent]}
          </label>
        ))}
      </div>
      <p id={note} className="text-body-sm text-ink-soft">
        {words.accentHint}
      </p>
    </div>
  );
}

/**
 * A chapter's settings, which a lead changes and saves with one button. Only what was changed is
 * sent, so that a lead who changes one setting never puts back another that a second lead changed
 * meanwhile. What cannot be a name or an XP is said under its field and nothing is sent; what is
 * typed stays whatever the server answers, until it is saved.
 */
export function SettingsForm({
  kept,
  zoneSaved,
  save,
}: {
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
  const [typed, setTyped] = useState<Typed>({});
  // What is wrong with a setting as it stands in its control, in the words under its field.
  const [wrong, setWrong] = useState<Partial<Record<SettingName, string>>>({});
  const [tries, setTries] = useState(0);
  const [saving, setSaving] = useState(false);
  const underWay = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const [xpLabel, xpNote] = [useId(), useId()];
  const device = deviceTimeZone();
  const fresh: Typed = zoneSaved || !isTimeZone(device) ? {} : { timeZone: device };
  const control = (setting: SettingName) => ({
    name: setting,
    value: typed[setting] ?? fresh[setting] ?? String(kept[setting]),
    onChange: (to: string | { target: { value: string } }) => {
      const value = typeof to === 'string' ? to : to.target.value;
      setTyped((before) => ({ ...before, [setting]: value }));
      // What was said of this setting was said of what stood here before.
      setWrong((before) => ({ ...before, [setting]: undefined }));
    },
  });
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
        saysWhy(setting, read.wrong[setting]),
      ]);
      setWrong(Object.fromEntries(sentences));
      const first = form.current?.elements.namedItem(found[0] ?? '');
      if (first instanceof HTMLElement) first.focus();
      return;
    }
    setWrong({});
    underWay.current = true;
    setSaving(true);
    void save(read.change)
      .then((saved) => {
        // The controls show what is kept from here on: a name without its outer spaces.
        if (saved) setTyped({});
      })
      .finally(() => {
        underWay.current = false;
        setSaving(false);
      });
  };
  return (
    <form
      ref={form}
      aria-label={words.title}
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
        hint={fresh.timeZone ? words.timeZoneNotSaved : words.timeZoneHint}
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
      <AccentChoice {...control('accent')} />
      <Choice
        label={words.leaderboard}
        hint={words.leaderboardHint}
        options={words.leaderboards}
        {...control('leaderboard')}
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
        <Button type="submit" loading={saving} {...oncePerGesture()}>
          {words.save}
        </Button>
      </div>
    </form>
  );
}
