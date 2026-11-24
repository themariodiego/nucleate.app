import {
  dayOf,
  timeOfDay,
  timeZoneOrDevice,
  type ChapterSettings,
  type SettingChanged,
  type SettingName,
} from '@nucleate/shared';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { EmptyState } from '../ui/empty-state';
import { zoneWords } from './settings-form';

const words = text.settings;

// The settings that are one of a few choices, with the words each choice is offered in.
const choices: Partial<Record<SettingName, Record<string, string>>> = {
  weekStart: words.days,
  accent: words.accents,
  leaderboard: words.leaderboards,
};

/** What a setting was or became, as the settings page itself says it: a number, or words in quotation marks. */
function valueWords(setting: SettingName, value: SettingChanged['from']): string {
  if (typeof value === 'number') return String(value);
  if (setting === 'timeZone') return words.quoted(zoneWords(value));
  return words.quoted(choices[setting]?.[value] ?? value);
}

/** One change as a sentence: who changed what from what to what, or set it to what it was. */
function sentence({
  by,
  setting,
  from,
  to,
}: Pick<SettingChanged, 'by' | 'setting' | 'from' | 'to'>) {
  const [who, what] = [by || words.someone, words.what[setting]];
  const [before, after] = [valueWords(setting, from), valueWords(setting, to)];
  return from === to ? words.set(who, what, after) : words.changed(who, what, before, after);
}

/**
 * The history of a chapter's settings, newest first: for each change who made it, what it changed
 * from what to what, and when, all three as the server says them. The day and the time are told in
 * the reader's own time zone, or their device's until they have chosen one, and also when this
 * browser does not know the one they chose.
 */
export function History({ history, older }: Pick<ChapterSettings, 'history' | 'older'>) {
  const zone = timeZoneOrDevice(useMe().member.timeZone);
  if (history.length === 0) return <EmptyState>{words.noHistory}</EmptyState>;
  return (
    <>
      <ul aria-label={words.history} className="grid grid-cols-1 divide-y divide-line">
        {history.map(({ id, by, at, setting, from, to }) => (
          <li key={id} className="grid grid-cols-1 gap-4 py-16 first:pt-0 last:pb-0">
            {/* A name of any length, a person's or a chapter's, breaks inside the card. */}
            <p className="wrap-anywhere">{sentence({ by, setting, from, to })}</p>
            <p className="text-body-sm text-ink-soft">
              <time dateTime={at}>
                {words.when(dayOf(new Date(at), zone), timeOfDay(new Date(at), zone))}
              </time>
            </p>
          </li>
        ))}
      </ul>
      {older && <p className="text-body-sm text-ink-soft">{words.older(history.length)}</p>}
    </>
  );
}
