import { can, type ChapterSettings, type Me } from '@nucleate/shared';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { keyboardIsOnPage } from '../ui/keyboard';
import { refusalOf } from '../api';
import { ProposalMemberChanged } from '../events/proposal-sign-in';
import { titleLink } from '../ui/title-link';
import { NotLoaded } from '../ui/not-loaded';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { settingsWords as words, text } from '../text';
import { Card } from '../ui/card';
import { History } from './history';
import { SettingsForm } from './settings-form';
import { useSettings } from './use-settings';
import { formWaiting, HistoryWaiting } from './waiting';

/**
 * The chapter's settings, for a lead: the form, and under it the history of every change. The
 * server has the last word on who may: its refusal, of the settings or of a change, is the same
 * page as the screen's own for a member who is no lead.
 */
function Settings({ chapter, member }: { chapter: Me['chapter']; member: string }) {
  const focus = useRef<{ name: string; radio?: string } | undefined>(undefined);
  const { state, guard, change, notALead } = useSettings(chapter.slug, member, () => {
    const el = document.activeElement;
    if (
      el instanceof HTMLInputElement ||
      el instanceof HTMLSelectElement ||
      el instanceof HTMLButtonElement
    ) {
      if (el.form && el.name)
        focus.current = {
          name: el.name,
          ...(el instanceof HTMLInputElement && el.type === 'radio' && { radio: el.value }),
        };
    }
  });
  const ready = state.kind === 'ready' ? state.data : undefined;
  const [last, setLast] = useState<ChapterSettings>();
  if (ready && ready !== last) setLast(ready);
  useLayoutEffect(() => {
    if (!ready || !focus.current) return;
    const { name, radio } = focus.current;
    focus.current = undefined;
    if (!keyboardIsOnPage()) return;
    const fields = document.querySelectorAll<HTMLElement>('main form [name]');
    [...fields]
      .find(
        (el) =>
          el.getAttribute('name') === name &&
          (radio === undefined || (el instanceof HTMLInputElement && el.value === radio)),
      )
      ?.focus();
  }, [ready]);
  const title = useTitleTakesKeyboard();
  const headingId = useId();
  if (notALead) return <NotForYourRole action="change-settings" saidByTheServer />;
  const waiting = state.kind === 'checking';
  const kept = ready ?? last;
  return (
    <>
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
            <NotLoaded says={words.notLoaded} retry={guard.check} />
          ))}
      </Card>
      {(ready ?? waiting) && (
        <section aria-labelledby={headingId}>
          <Card className="grid grid-cols-1 gap-16">
            <h2 id={headingId} className="text-title-sm">
              {words.history}
            </h2>
            {ready ? <History history={ready.history} older={ready.older} /> : <HistoryWaiting />}
          </Card>
        </section>
      )}
    </>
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
