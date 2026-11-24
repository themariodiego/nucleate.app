import { can, type Me } from '@nucleate/shared';
import { useId } from 'react';
import { Bar, NotLoaded } from '../home-screen';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { text } from '../text';
import { Card } from '../ui/card';
import { History } from './history';
import { SettingsForm } from './settings-form';
import { useSettings } from './use-settings';

const words = text.settings;

/** A label and its control in grey, twice, while the settings are on their way. */
const formWaiting = (
  <div aria-hidden className="grid grid-cols-1 gap-24">
    {[words.name, words.timeZone].map((label) => (
      <div key={label} className="grid grid-cols-1 gap-8">
        <p className="text-body-sm">
          <Bar>{label}</Bar>
        </p>
        <div className="h-control rounded-field bg-line" />
      </div>
    ))}
  </div>
);
/** One change in grey: its sentence and its day. */
const historyWaiting = (
  <div aria-hidden className="grid grid-cols-1 gap-4">
    <p>
      <Bar>{words.noAnswer}</Bar>
    </p>
    <p className="text-body-sm">
      <Bar>{words.history}</Bar>
    </p>
  </div>
);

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
        </div>
        {kept && <SettingsForm kept={kept.settings} save={change} />}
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
            {kept ? <History history={kept.history} older={kept.older} /> : historyWaiting}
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
