import { can, type ChapterSettings, type Me } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { useMemberFocus } from '../ui/member-focus';
import { refusalOf } from '../api';
import { ProposalMemberChanged } from '../events/proposal-sign-in';
import { titleLink } from '../ui/title-link';
import { NotLoaded } from '../ui/not-loaded';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { importWords, settingsWords as words, text } from '../text';
import { Card } from '../ui/card';
import { VerifiedPanel } from '../ui/verified-panel';
import { ExportCard } from './export-card';
import { History } from './history';
import { SettingsForm } from './settings-form';
import { SlackCard } from './slack-card';
import { useSettings } from './use-settings';
import { formWaiting, HistoryWaiting } from './waiting';

/**
 * The chapter's settings, for a lead: the form, and under it the history of every change. The
 * server has the last word on who may: its refusal, of the settings or of a change, is the same
 * page as the screen's own for a member who is no lead.
 */
function Settings({ chapter, member }: { chapter: Me['chapter']; member: string }) {
  const scope = useRef<HTMLDivElement>(null);
  const historyTitle = useRef<HTMLHeadingElement>(null);
  const { remember, restore } = useMemberFocus(scope);
  const { state, guard, change, refresh, notALead } = useSettings(chapter.slug, member, remember);
  const ready = state.kind === 'ready' ? state.data : undefined;
  const [last, setLast] = useState<ChapterSettings>();
  if (ready && ready !== last) setLast(ready);
  useLayoutEffect(() => {
    const temporary = state.kind === 'refused' && refusalOf(state.error) === 'failed';
    restore(temporary ? 'retry' : state.kind, (missing) => {
      if (missing.startsWith('history-')) historyTitle.current?.focus();
      return true;
    });
  }, [state, restore]);
  const title = useTitleTakesKeyboard();
  const headingId = useId();
  const importHeadingId = useId();
  if (notALead) return <NotForYourRole action="change-settings" saidByTheServer />;
  const waiting = state.kind === 'checking';
  const kept = ready ?? last;
  return (
    <div ref={scope} className="contents">
      <Card aria-busy={waiting || undefined} className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...title} className="text-title sm:text-title-lg">
            {text.settings.title}
          </h1>
          <p className="text-body-sm break-words text-ink-soft">{words.whatFor(chapter.name)}</p>
          {waiting && <p className="sr-only">{text.load.waiting}</p>}
        </div>
        {kept && (
          <SettingsForm
            covered={!ready}
            kept={kept.settings}
            zoneSaved={kept.timeZoneSaved}
            save={change}
          />
        )}
        {waiting && formWaiting}
        {state.kind === 'changed' && <ProposalMemberChanged focus />}
        {state.kind === 'refused' &&
          (refusalOf(state.error) === 'signed-out' ? (
            <div className="grid gap-8">
              <p role="alert">{text.proposals.signInToRead}</p>
              <a className={titleLink} href="/">
                {text.events.signInAgain}
              </a>
            </div>
          ) : (
            <NotLoaded announce says={words.notLoaded} retry={guard.check} />
          ))}
      </Card>
      {(kept ?? waiting) && (
        <section aria-labelledby={headingId} hidden={!ready && !waiting}>
          <Card className="grid grid-cols-1 gap-16">
            <h2
              id={headingId}
              data-member-focus="history-heading"
              ref={historyTitle}
              tabIndex={-1}
              className="text-title-sm"
            >
              {words.history}
            </h2>
            {kept && <History covered={!ready} history={kept.history} older={kept.older} />}
            {waiting && <HistoryWaiting />}
          </Card>
        </section>
      )}
      {ready && (
        <section aria-labelledby={importHeadingId}>
          <Card className="grid grid-cols-1 justify-items-start gap-12">
            <h2 id={importHeadingId} className="text-title-sm">
              {importWords.settingsCardTitle}
            </h2>
            <p className="w-fit max-w-form text-body-sm text-ink-soft">
              {importWords.settingsCardWhatFor}
            </p>
            <Link
              to="/$chapter/settings/import"
              params={{ chapter: chapter.slug }}
              state={{ pressed: 'ifUnclaimed' }}
              className={titleLink}
            >
              {importWords.settingsCardLink}
            </Link>
          </Card>
        </section>
      )}
      {ready && (
        <SlackCard
          chapter={chapter.slug}
          member={member}
          onSaved={refresh}
          onChanged={guard.check}
        />
      )}
      <VerifiedPanel data={ready} fallback={null} ticket={guard.ticket}>
        {() => <ExportCard chapter={chapter.slug} member={member} onChanged={guard.check} />}
      </VerifiedPanel>
    </div>
  );
}

/**
 * A chapter's settings page, `/<chapter>/settings`. It is a lead's: a member or a coordinator who
 * comes to its address is told so in plain words, and the server refuses them whatever a screen
 * shows. The one permissions function says who may.
 */
export function SettingsScreen() {
  const me = useMe();
  if (!can(me.member, 'change-settings')) return <NotForYourRole action="change-settings" />;
  return (
    <Settings
      key={me.chapter.slug + '/' + me.member.id}
      chapter={me.chapter}
      member={me.member.id}
    />
  );
}
