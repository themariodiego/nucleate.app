import {
  dayOf,
  timeOfDay,
  timeZoneOrDevice,
  type ChapterSettings,
  type HistoryEntry,
  type SettingChanged,
  type SettingName,
} from '@nucleate/shared';
import { useEffect, useRef, useState } from 'react';
import { useMe } from '../shell/chapter';
import { settingsWords as words, text } from '../text';
import { Button } from '../ui/button';
import { EmptyState } from '../ui/empty-state';
import { zoneWords } from './settings-form';

// The settings that are one of a few choices, with the words each choice is offered in.
const choices: Partial<Record<SettingName, Record<string, string>>> = {
  weekStart: words.days,
  accent: words.accents,
  leaderboard: words.leaderboards,
};

/** What a setting was or became, as the settings page itself says it: a number, or words in quotation marks. */
function valueWords(setting: SettingName, value: SettingChanged['from']): string {
  if (value === null) return words.unset;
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

/** One entry as a sentence: a setting's change, XP a lead corrected (story 8.1), a batch import (story 11.5), or (story 3.6, answer A40) a comment a lead deleted, by the names and the title as they are now. */
function sentenceOf(entry: HistoryEntry) {
  if ('setting' in entry) return sentence(entry);
  const who = entry.by || words.someone;
  if (entry.kind === 'account-deleted') return words.accountDeleted(who);
  if (entry.kind === 'slack-changed') return words.slackChanged(who, entry.action);
  if (entry.kind === 'release-notes-sent') {
    return words.releaseNotesSent(who, entry.version, entry.recipientCount);
  }
  if (entry.kind === 'xp-corrected') {
    return words.correctedXp(who, entry.member, entry.xp, entry.reason);
  }
  if ('count' in entry) {
    return entry.kind === 'members-imported'
      ? words.importedMembers(who, entry.count)
      : words.importedEvents(who, entry.count);
  }
  return words.deletedComment(who, entry.author, entry.task.title);
}

/** How many changes are shown at first, and how many more with each press of "Show older changes". */
const step = 20;

/**
 * The history of a chapter's settings, newest first: the newest twenty, and twenty more with each
 * press, up to the hundred the server answers; a line under the hundredth says when older ones
 * are kept. For each change who made it, what it changed from what to what, and when, all three
 * as the server says them. The day and the time are told in
 * the reader's own time zone, or their device's until they have chosen one, and also when this
 * browser does not know the one they chose.
 */
export function History({
  history,
  older,
  covered,
}: Pick<ChapterSettings, 'history' | 'older'> & { covered: boolean }) {
  const zone = timeZoneOrDevice(useMe().member.timeZone);
  // How many of the changes are shown, the newest first, and the first of those shown last.
  const [shown, setShown] = useState(step);
  const [firstNew, setFirstNew] = useState<string>();
  const list = useRef<HTMLUListElement>(null);
  // The button leaves or moves down as older changes come: the keyboard goes to the first of them.
  useEffect(() => {
    const entry =
      firstNew &&
      list.current?.querySelector(`[data-member-focus="history-${CSS.escape(firstNew)}"]`);
    if (entry instanceof HTMLElement) entry.focus();
  }, [firstNew]);
  if (covered) return null;
  if (history.length === 0) return <EmptyState>{words.noHistory}</EmptyState>;
  const visible = Math.max(shown, history.findIndex((entry) => entry.id === firstNew) + 1);
  return (
    <>
      <ul ref={list} aria-label={words.history} className="grid grid-cols-1 divide-y divide-line">
        {history.slice(0, visible).map((entry) => (
          <li
            key={entry.id}
            data-member-focus={'history-' + entry.id}
            // Only to be given the keyboard as it is first shown: no stop for Tab.
            tabIndex={-1}
            className="grid grid-cols-1 gap-4 py-16 first:pt-0 last:pb-0"
          >
            {/* A name of any length, a person's or a chapter's, breaks inside the card. */}
            <p className="wrap-anywhere">{sentenceOf(entry)}</p>
            <p className="text-body-sm text-ink-soft">
              <time dateTime={entry.at}>
                {text.when(dayOf(new Date(entry.at), zone), timeOfDay(new Date(entry.at), zone))}
              </time>
            </p>
          </li>
        ))}
      </ul>
      {history.length > visible ? (
        <Button
          variant="secondary"
          data-member-focus="history-more"
          onClick={() => {
            setFirstNew(history[visible]?.id);
            setShown(visible + step);
          }}
        >
          {words.showOlder}
        </Button>
      ) : (
        older && <p className="text-body-sm text-ink-soft">{words.older(history.length)}</p>
      )}
    </>
  );
}
