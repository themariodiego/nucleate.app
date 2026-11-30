import { mailKinds, type MailKind, type MailPreferences } from '@nucleate/shared';
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Bar } from '../ui/skeleton';
import { api, useAnswer } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { Centred } from '../ui/centred';

const words = text.notifications;
export function MailPreferencesCard() {
  const { chapter } = useMe();
  const answer = useAnswer(() => api.mailPreferences(chapter.slug));
  const [saved, setSaved] = useState<MailPreferences>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const values = saved ?? (answer.state === 'ready' ? answer.data : undefined);
  const change = async (kind: MailKind, enabled: boolean) => {
    if (!values || pending) return;
    setSaved({ ...values, [kind]: enabled });
    setPending(true);
    setFailed(false);
    try {
      setSaved(await api.changeMailPreference(chapter.slug, kind, enabled));
    } catch {
      setSaved(values);
      // A lost reply may still have committed. Reconcile without unmounting the checkboxes.
      const confirmed = await api.mailPreferences(chapter.slug).catch(() => values);
      setSaved(confirmed);
      setFailed(confirmed[kind] !== enabled);
    } finally {
      setPending(false);
    }
  };
  return (
    <Card>
      <fieldset aria-busy={pending || undefined} className="grid gap-8">
        <legend className="mb-8 text-title-sm">{words.preferences}</legend>
        {answer.state === 'loading' && (
          <>
            <p role="status" className="sr-only">
              {text.load.waiting}
            </p>
            {mailKinds.map((kind) => (
              <div key={kind} aria-hidden className="flex min-h-control items-center gap-12">
                <span className="size-16 rounded-field bg-line" />
                <Bar>{words.kinds[kind]}</Bar>
              </div>
            ))}
          </>
        )}
        {answer.state === 'refused' && (
          <NotLoaded says={words.preferencesFailed} retry={answer.retry} />
        )}
        {values &&
          mailKinds.map((kind) => (
            <label key={kind} className="flex min-h-control w-fit items-center gap-12">
              <input
                type="checkbox"
                checked={values[kind]}
                aria-disabled={pending || undefined}
                onChange={(e) => void change(kind, e.currentTarget.checked)}
                className="size-16 accent-ink"
              />
              {words.kinds[kind]}
            </label>
          ))}
        {failed && <p role="alert">{words.preferenceFailed}</p>}
      </fieldset>
    </Card>
  );
}
export function Unsubscribe() {
  const [token] = useState(() => location.hash.slice(1));
  const answer = useAnswer(() => api.stopMail(token));
  return (
    <Centred>
      {answer.state === 'refused' &&
        (answer.refusal === 'not-found' ? (
          <div className="grid justify-items-start gap-12">
            <h1 className="text-title-sm">{words.stopInvalid}</h1>
            <p className="text-body-sm text-ink-soft">{words.stopAdvice}</p>
            <Link
              to="/"
              className="inline-flex min-h-control-dense items-center underline underline-offset-4"
            >
              {text.home.toYourChapter}
            </Link>
          </div>
        ) : (
          <NotLoaded says={words.stopFailed} retry={answer.retry} />
        ))}
      {answer.state !== 'refused' && (
        <h1 aria-live="polite" className="text-title-sm">
          {answer.state === 'ready' ? words.stopped : words.stopping}
        </h1>
      )}
      {answer.state === 'ready' && answer.data && (
        <Link
          to="/$chapter/notifications"
          params={{ chapter: answer.data }}
          className="inline-flex min-h-control-dense items-center underline underline-offset-4"
        >
          {words.preferences}
        </Link>
      )}
    </Centred>
  );
}
