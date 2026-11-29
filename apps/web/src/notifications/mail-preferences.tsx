import { mailKinds, type MailKind, type MailPreferences } from '@nucleate/shared';
import { useState } from 'react';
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
    if (!values) return;
    setSaved({ ...values, [kind]: enabled });
    setPending(true);
    setFailed(false);
    try {
      setSaved(await api.changeMailPreference(chapter.slug, kind, enabled));
    } catch {
      setSaved(undefined);
      setFailed(true);
      answer.retry();
    } finally {
      setPending(false);
    }
  };
  return (
    <Card>
      <fieldset disabled={pending} className="grid gap-8">
        <legend className="mb-8 text-title-sm">{words.preferences}</legend>
        {answer.state === 'loading' && <p role="status">{text.load.waiting}</p>}
        {answer.state === 'refused' && (
          <NotLoaded says={words.preferencesFailed} retry={answer.retry} />
        )}
        {values &&
          mailKinds.map((kind) => (
            <label key={kind} className="flex min-h-control w-fit items-center gap-12">
              <input
                type="checkbox"
                checked={values[kind]}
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
      {answer.state === 'refused' ? (
        <NotLoaded says={words.stopFailed} retry={answer.retry} />
      ) : (
        <h1 role="status" className="text-title-sm">
          {answer.state === 'ready' ? words.stopped : words.stopping}
        </h1>
      )}
    </Centred>
  );
}
