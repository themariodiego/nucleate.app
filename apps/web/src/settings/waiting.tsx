import {
  accents,
  chapterNameMost,
  dayOf,
  startingSettings,
  timeOfDay,
  xpLimits,
} from '@nucleate/shared';
import { slackUpdateKinds } from '@nucleate/shared/slack';
import { settingsWords as words, slackWords, text } from '../text';
import { waitingBlock as block, waitingLine as line } from '../ui/skeleton';
import { sizes } from './change';

/** A currency's code, for the room it takes in a label: every chapter's is three capitals. */
const aCurrency = startingSettings.currency;

/** A menu under its label, with its line of help. */
const choice = (label: string, hint: string, room = '') => (
  <div className="grid grid-cols-1 gap-8">
    {line(label)}
    {block('h-control-dense rounded-field')}
    {line(hint, `text-body-sm ${room}`)}
  </div>
);

/**
 * The settings form while the settings are asked for: its own layout, with a grey bar along each
 * line of its words and a grey block for each control. The words are the form's own, so each bar
 * and block takes exactly the room of what replaces it, at every width, and nothing under the
 * form moves when the settings come. Nobody reads or reaches any of it.
 */
export const formWaiting = (
  <div aria-hidden className="grid grid-cols-1 gap-24">
    <div className="grid grid-cols-1 gap-8">
      {line(words.name)}
      {block('h-control rounded-field')}
      {line(words.nameHint(chapterNameMost), 'text-body-sm max-sm:min-h-two-lines')}
    </div>
    {choice(words.timeZone, words.timeZoneHint, 'max-sm:min-h-two-lines')}
    {choice(words.weekStart, words.weekStartHint)}
    <div className="grid grid-cols-1 gap-8">
      {line(words.accent)}
      <div className="flex flex-wrap gap-8">
        {accents.map((accent) => (
          <span
            key={accent}
            className="inline-flex h-control-dense items-center gap-8 rounded-control bg-line px-16 text-body-sm"
          >
            <span className="size-16" />
            <span className="invisible">{words.accents[accent]}</span>
          </span>
        ))}
      </div>
      {line(words.accentHint)}
    </div>
    {choice(words.leaderboard, words.leaderboardHint)}
    <div className="grid gap-8">
      {line(words.currency)}
      {block('h-control-dense rounded-field')}
    </div>
    <div className="grid gap-8">
      {line(words.budgetLimit(aCurrency))}
      {block('h-control rounded-field')}
      {line(words.budgetHint, 'text-body-sm')}
    </div>
    <div className="grid grid-cols-1 gap-16">
      <div className="grid grid-cols-1 gap-4">
        {line(words.xp, 'text-body')}
        {line(words.xpHint(xpLimits.least, xpLimits.most))}
      </div>
      {sizes.map((size) => (
        <div key={size} className="grid grid-cols-1 gap-8">
          {line(words.sizes[size])}
          {block('h-control rounded-field')}
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 gap-8">
      {line(words.allSaved, 'min-h-two-lines text-body-sm')}
      {block('h-control rounded-control')}
    </div>
  </div>
);

/** One change in grey, while the history is on its way: its sentence, and its day and time. */
export function HistoryWaiting() {
  const now = new Date();
  const change = words.changed(
    words.someone,
    words.what.accent,
    words.quoted(words.accents.green),
    words.quoted(words.accents.blue),
  );
  return (
    <div aria-hidden className="grid grid-cols-1 gap-4">
      {line(change, 'text-body leading-reading')}
      {line(text.when(dayOf(now), timeOfDay(now)))}
    </div>
  );
}

/** The Slack settings card while its configuration is loading: matches the form and recent posts. */
export const slackWaiting = (
  <div aria-hidden className="grid grid-cols-1 gap-24">
    <div className="grid grid-cols-1 gap-8">
      {line(slackWords.webhookLabel)}
      {block('h-control rounded-field')}
      {line(slackWords.webhookHintNew, 'text-body-sm max-sm:min-h-two-lines')}
    </div>
    <div className="grid grid-cols-1 gap-8">
      {line(slackWords.updatesLegend)}
      <div className="grid grid-cols-1 gap-4">
        {slackUpdateKinds.map((kind) => (
          <div key={kind} className="flex min-h-control-dense items-center gap-12">
            <span className="size-16 shrink-0 rounded-tag bg-line" />
            {line(slackWords.updates[kind], 'text-body')}
          </div>
        ))}
      </div>
      {line(slackWords.privacyNote, 'text-body-sm')}
    </div>
    <div className="flex flex-wrap items-center gap-12">
      <span className="inline-flex h-control items-center rounded-control bg-line px-24 text-body">
        <span className="invisible">{slackWords.save}</span>
      </span>
      <span className="inline-flex h-control items-center rounded-control bg-line px-24 text-body">
        <span className="invisible">{slackWords.sendTest}</span>
      </span>
    </div>
    <div className="grid grid-cols-1 gap-12 border-t border-line pt-16">
      {line(slackWords.recentPosts, 'text-body')}
      {line(slackWords.noPosts, 'text-body-sm')}
    </div>
  </div>
);
