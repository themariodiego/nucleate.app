import { can, type Me } from '@nucleate/shared';
import { useId } from 'react';
import { NotLoaded } from '../ui/not-loaded';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { text } from '../text';
import { Card } from '../ui/card';
import { History } from './history';
import { SettingsForm } from './settings-form';
import { useSettings } from './use-settings';
import { formWaiting, HistoryWaiting } from './waiting';

const words = text.settings;

/**
 * The chapter's settings, for a lead: the form, and under it the history of every change. The
 * server has the last word on who may: its refusal, of the settings or of a change, is the same
 * page as the screen's own for a member who is no lead.
 */
function Settings({ chapter }: { chapter: Me['chapter'] }) {
  const { loaded, kept, notALead, change } = useSettings(chapter.slug);
  const title = useTitleTakesKeyboard();
  const headingId = useId();
  if (notALead) return <NotForYourRole action="change-settings" saidByTheServer />;
  const waiting = !kept && loaded.state === 'loading';
  return (
    <>
      <Card aria-busy={waiting || undefined} className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...title} className="text-title sm:text-title-lg">
            {words.title}
          </h1>
          <p className="text-body-sm break-words text-ink-soft">{words.whatFor(chapter.name)}</p>
          {waiting && <p className="sr-only">{text.load.waiting}</p>}
        </div>
        {kept && (
          <SettingsForm
            key={kept.settings.currency}
            kept={kept.settings}
            zoneSaved={kept.timeZoneSaved}
            save={change}
          />
        )}
        {waiting && formWaiting}
        {!kept && loaded.state === 'refused' && (
          <NotLoaded says={words.notLoaded} retry={loaded.retry} />
        )}
      </Card>
      {(kept ?? waiting) && (
        <section aria-labelledby={headingId}>
          <Card className="grid grid-cols-1 gap-16">
            <h2 id={headingId} className="text-title-sm">
              {words.history}
            </h2>
            {kept ? <History history={kept.history} older={kept.older} /> : <HistoryWaiting />}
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
  return <Settings chapter={me.chapter} />;
}
