import { mailKinds, type MailKind, type MailPreferences } from '@nucleate/shared';
import { useLayoutEffect, useRef, useState } from 'react';
import { useRecipient } from './use-recipient';
import { denyRecipient, recipientDenied } from './recipient-check';
import { Link } from '@tanstack/react-router';
import { Bar } from '../ui/skeleton';
import { api, refusalOf } from '../api';
import { Notice } from '../home-screen';
import { useMe } from '../shell/chapter';
import { emailPreferenceWords as words, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { Centred } from '../ui/centred';
import { oncePerGesture } from '../ui/keyboard';

// Returning to this route can mount a new form before its predecessor's write finishes.
const preferenceReceipts = new EventTarget();
const readPreferences = async (chapter: string, memberId: string) => ({
  memberId,
  data: await api.mailPreferences(chapter, memberId),
});
export function MailPreferencesCard({
  verified,
  remember,
  restore,
}: {
  verified: boolean;
  remember: () => void;
  restore: (state: string) => void;
}) {
  const { chapter, member } = useMe();
  const { state, guard, refresh } = useRecipient(
    chapter.slug,
    member.id,
    readPreferences,
    remember,
  );
  const receiptKey = chapter.slug + '/' + member.id;
  useLayoutEffect(() => {
    preferenceReceipts.addEventListener(receiptKey, refresh);
    return () => {
      preferenceReceipts.removeEventListener(receiptKey, refresh);
    };
  }, [receiptKey, refresh]);
  const [pending, setPending] = useState<{ kind: MailKind; enabled: boolean }>();
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    if (verified) restore(state.kind);
  }, [state, verified, restore]);
  const values = state.kind === 'ready' ? state.data : undefined;
  async function change(kind: MailKind, enabled: boolean) {
    const ticket = guard.ticket();
    if (!ticket || !verified || pending) return;
    setPending({ kind, enabled });
    setFailed(false);
    let saved: MailPreferences | undefined;
    try {
      saved = await api.changeMailPreference(chapter.slug, kind, enabled, member.id);
    } catch (error) {
      // A lost reply may have committed. A general read failure keeps the last known value
      // in this verified visit. A changed identity covers the entire recipient view.
      let refusal = error;
      if (!recipientDenied(error)) {
        try {
          saved = await api.mailPreferences(chapter.slug, member.id);
        } catch (readError) {
          refusal = readError;
        }
      }
      if (recipientDenied(refusal)) {
        // Only the visit which issued the write can deny its siblings. A newly authenticated
        // form instead asks for its own value, including after a lost acknowledgement.
        if (ticket.current()) denyRecipient(chapter.slug, member.id, refusal);
        else preferenceReceipts.dispatchEvent(new Event(receiptKey));
        setPending(undefined);
        return;
      }
    }
    const confirmed = saved;
    const delivered = await ticket.resume((sameVisit) => {
      if (sameVisit && confirmed) ticket.update({ memberId: member.id, data: confirmed });
      setFailed(confirmed?.[kind] !== enabled);
      setPending(undefined);
      if (!sameVisit) refresh();
    });
    if (!delivered) {
      setPending(undefined);
      preferenceReceipts.dispatchEvent(new Event(receiptKey));
    }
  }
  if (!verified) return null;
  return (
    <Card>
      <fieldset aria-busy={Boolean(pending) || undefined} className="grid gap-8">
        <legend className="mb-8 text-title-sm">{words.preferences}</legend>
        {state.kind === 'checking' && (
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
        {state.kind === 'refused' && (
          <NotLoaded says={words.preferencesFailed} retry={guard.check} />
        )}
        {values &&
          mailKinds.map((kind) => (
            <label key={kind} className="flex min-h-control w-fit items-center gap-12">
              <input
                type="checkbox"
                data-member-focus={'preference-' + kind}
                checked={pending?.kind === kind ? pending.enabled : values[kind]}
                aria-disabled={Boolean(pending) || undefined}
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
type StopState =
  | { kind: 'confirm' }
  | { kind: 'stopping' }
  | { kind: 'done'; chapter: string | null }
  | { kind: 'invalid'; tried: boolean }
  | { kind: 'failed' };

/**
 * Unsubscribe screen at `/settings/unsubscribe#<token>`. Opening the page never calls the API
 * automatically so email security link scanners cannot silently turn off a member's emails.
 * Pressing the confirmation button submits the token, strips `#<token>` once answered, and moves
 * keyboard focus onto the resulting status heading.
 */
export function Unsubscribe({ token }: { token: string }) {
  const [tokenEntry, setTokenEntry] = useState(() => ({
    prev: token,
    active: token,
    generation: 0,
  }));
  const [state, setState] = useState<StopState>(() =>
    token ? { kind: 'confirm' } : { kind: 'invalid', tried: false },
  );
  const inFlight = useRef<{ id: number; generation: number } | null>(null);
  const nextRequestId = useRef(0);

  if (token !== tokenEntry.prev) {
    if (token) {
      setTokenEntry({ prev: token, active: token, generation: tokenEntry.generation + 1 });
      setState({ kind: 'confirm' });
    } else {
      setTokenEntry({ ...tokenEntry, prev: token });
    }
  }

  useLayoutEffect(() => {
    // Discard any earlier stopMail request if a new non-empty token arrived or the screen unmounts.
    inFlight.current = null;
    return () => {
      inFlight.current = null;
    };
  }, [tokenEntry.generation]);

  const submit = () => {
    const current = tokenEntry.active;
    const { generation } = tokenEntry;
    if (!current || inFlight.current?.generation === generation) return;
    const id = ++nextRequestId.current;
    inFlight.current = { id, generation };
    setState({ kind: 'stopping' });
    void api.stopMail(current).then(
      (chapter) => {
        if (inFlight.current?.id !== id) return;
        inFlight.current = null;
        history.replaceState(null, '', location.pathname);
        setState({ kind: 'done', chapter });
      },
      (error: unknown) => {
        if (inFlight.current?.id !== id) return;
        inFlight.current = null;
        if (refusalOf(error) === 'not-found') {
          history.replaceState(null, '', location.pathname);
          setState({ kind: 'invalid', tried: true });
          return;
        }
        setState({ kind: 'failed' });
      },
    );
  };

  if (state.kind === 'failed') {
    return (
      <Centred>
        <Notice
          takesKeyboard
          title={text.load.failed}
          action={<Button {...oncePerGesture(submit)}>{text.load.retry}</Button>}
        >
          <p className="text-body-sm text-ink-soft">{words.stopFailed}</p>
        </Notice>
      </Centred>
    );
  }
  if (state.kind === 'invalid') {
    return (
      <Centred>
        <Notice
          takesKeyboard={state.tried}
          title={words.stopInvalid}
          action={
            <Link
              to="/"
              className="inline-flex min-h-control-dense items-center underline underline-offset-4"
            >
              {text.home.toYourChapter}
            </Link>
          }
        >
          <p className="text-body-sm text-ink-soft">{words.stopAdvice}</p>
        </Notice>
      </Centred>
    );
  }
  if (state.kind === 'done') {
    return (
      <Centred>
        <Notice
          takesKeyboard
          title={words.stopped}
          action={
            state.chapter ? (
              <Link
                to="/$chapter/notifications"
                params={{ chapter: state.chapter }}
                className="inline-flex min-h-control-dense items-center underline underline-offset-4"
              >
                {words.preferences}
              </Link>
            ) : undefined
          }
        >
          <p className="text-body-sm text-ink-soft">{words.stopAdvice}</p>
        </Notice>
      </Centred>
    );
  }
  return (
    <Centred>
      <Notice
        title={words.stopConfirmTitle}
        action={
          <Button loading={state.kind === 'stopping'} {...oncePerGesture(submit)}>
            {words.stopConfirmAction}
          </Button>
        }
      >
        <p className="text-body-sm text-ink-soft">{words.stopConfirmSays}</p>
      </Notice>
    </Centred>
  );
}
