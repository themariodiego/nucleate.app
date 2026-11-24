import {
  accents,
  chapterNameMost,
  isTimeZone,
  settingNames,
  settingsChangeSchema,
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
import { text } from '../text';
import { Button } from '../ui/button';
import { Choice } from '../ui/choice';
import { Field } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { useToast } from '../ui/toast';

const words = text.settings;
const sizes = ['xpSmall', 'xpMedium', 'xpLarge'] as const;
const isSize = (setting: string) => sizes.some((size) => size === setting);

/** A time zone as the menu and the history name it; one this browser does not know, as it is written. */
export const zoneWords = (zone: string) => (isTimeZone(zone) ? timeZoneLabel(zone) : zone);

// Each accent's own colour, whatever the chapter's accent is: the palette's tokens.
const swatches: Record<Accent, string> = {
  green: 'bg-green',
  blue: 'bg-blue',
  purple: 'bg-purple',
  yellow: 'bg-yellow',
  red: 'bg-red',
};
// A pill like a chip: white with an edge, and black when it is the one chosen. The radio button in
// it is the browser's own, drawn nowhere, so the keyboard's ring is the pill's.
const pill =
  'relative inline-flex h-control-dense cursor-pointer items-center gap-8 rounded-control border border-line-strong bg-surface px-16 text-body-sm ease-brand select-none hover:bg-line has-[:checked]:border-transparent has-[:checked]:bg-ink has-[:checked]:text-surface has-[:checked]:hover:bg-ink-hover has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink has-[:focus-visible]:outline-solid motion-safe:transition motion-safe:duration-fast';

/** The chapter's accent, one of the palette's five: each by its colour and its name. */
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
            <span aria-hidden className={`size-16 rounded-control ${swatches[accent]}`} />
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
  save,
}: {
  kept: Settings;
  /** Asks the server for the change, and answers whether it was made. */
  save: (change: SettingsChange) => Promise<boolean>;
}) {
  // What the lead typed or chose and has not saved, as the controls hold it; the rest is as kept.
  const [typed, setTyped] = useState<Partial<Record<SettingName, string>>>({});
  const [wrong, setWrong] = useState<SettingName[]>([]);
  const [tries, setTries] = useState(0);
  const [saving, setSaving] = useState(false);
  const underWay = useRef(false);
  const form = useRef<HTMLFormElement>(null);
  const [xpLabel, xpNote] = [useId(), useId()];
  const showToast = useToast();
  const control = (setting: SettingName) => ({
    name: setting,
    value: typed[setting] ?? String(kept[setting]),
    onChange: (to: string | { target: { value: string } }) => {
      const value = typeof to === 'string' ? to : to.target.value;
      setTyped((before) => ({ ...before, [setting]: value }));
      // What was said of this setting was said of what stood here before.
      setWrong((before) => before.filter((one) => one !== setting));
    },
  });
  const zones = useMemo(
    // By the words they are read in, so that typing a place's first letters finds it.
    (): Record<string, string> =>
      Object.fromEntries(
        timeZones(startingSettings.timeZone, kept.timeZone)
          .map((zone): [string, string] => [zone, zoneWords(zone)])
          .sort(([, one], [, other]) => one.localeCompare(other)),
      ),
    [kept.timeZone],
  );

  const nothingChanged = () => {
    setTyped({});
    setWrong([]);
    showToast({ message: words.nothingChanged });
  };
  const submit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (underWay.current) return;
    setTries(tries + 1);
    // XP is a whole number written in digits, and anything else no number at all.
    const said = Object.entries(typed).map(([setting, value]) => {
      const digits = /^\d+$/.test(value.trim()) ? Number(value) : Number.NaN;
      return [setting, isSize(setting) ? digits : value];
    });
    if (said.length === 0) {
      nothingChanged();
      return;
    }
    const asked = settingsChangeSchema.safeParse(Object.fromEntries(said));
    if (!asked.success) {
      const found = settingNames.filter((setting) =>
        asked.error.issues.some(({ path: [part] }) => part === setting),
      );
      setWrong(found);
      const first = form.current?.elements.namedItem(found[0] ?? '');
      if (first instanceof HTMLElement) first.focus();
      return;
    }
    const changed = Object.entries(asked.data).filter(
      ([setting, value]) => value !== kept[setting as SettingName],
    );
    if (changed.length === 0) {
      nothingChanged();
      return;
    }
    setWrong([]);
    underWay.current = true;
    setSaving(true);
    void save(Object.fromEntries(changed))
      .then((saved) => {
        // The controls show what is kept from here on: a name without its outer spaces.
        if (saved) setTyped({});
      })
      .finally(() => {
        underWay.current = false;
        setSaving(false);
      });
  };
  const xpError = (size: SettingName) =>
    wrong.includes(size) ? words.notXp(xpLimits.least, xpLimits.most) : undefined;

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
        error={wrong.includes('name') ? words.noName : undefined}
        errorNumber={tries}
        maxLength={chapterNameMost}
        autoComplete="off"
        steady
        {...control('name')}
      />
      <Choice
        label={words.timeZone}
        hint={words.timeZoneHint}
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
            {words.xpHint}
          </p>
        </div>
        {sizes.map((size) => (
          <Field
            key={size}
            label={words.sizes[size]}
            error={xpError(size)}
            errorNumber={tries}
            inputMode="numeric"
            autoComplete="off"
            {...control(size)}
          />
        ))}
      </div>
      {/* One press for each gesture: a second click would find nothing changed, and say so. */}
      <Button type="submit" loading={saving} {...oncePerGesture()}>
        {words.save}
      </Button>
    </form>
  );
}
