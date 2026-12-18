import { useEffect, useRef, useState } from 'react';
import { api, refusalOf } from './api';
import { CouldNotLoad, invitedTo, Notice } from './home-screen';
import { clearPendingProposalDrafts } from './pwa/last-place';
import { invitationLinkWords, text } from './text';
import { Button } from './ui/button';
import { Centred } from './ui/centred';
import { oncePerGesture } from './ui/keyboard';

type InvitationState =
  | { kind: 'confirm' }
  | { kind: 'opening' }
  | { kind: 'redirecting' }
  | { kind: 'joined'; chapterName: string }
  | { kind: 'failed' }
  | { kind: 'too-many-requests' }
  | { kind: 'invalid'; tried: boolean };

/**
 * Hands an invitation's token over. One that no longer works is no news to somebody who is signed
 * in, as its owner is who opens it a second time: for them it counts as opened, and they go home.
 */
async function open(token: string) {
  try {
    return await api.openInvitation(token);
  } catch (refused) {
    const stillSignedIn = () =>
      api.session().then(
        () => true,
        () => false,
      );
    if (refusalOf(refused) !== 'not-found' || !(await stillSignedIn())) throw refused;
    return undefined;
  }
}

/**
 * Where an invitation's link leads: `/invitation#<token>`, the token in the part of an address a
 * browser sends to no server, as a sign-in link's is (`sign-in-link-screen.tsx`). Opening the page
 * never consumes the token automatically (so email security scanners cannot burn one-time
 * invitations: question Q48). Pressing the confirmation button sends the token and removes
 * `#<token>` from the address bar once answered. Somebody the directory did not know until then is
 * signed in and taken to the chapter that invited them. Somebody it knew becomes a member and is
 * asked to sign in the usual way (question Q52).
 */
export function InvitationScreen() {
  const [token] = useState(() => location.hash.slice(1));
  const [state, setState] = useState<InvitationState>(() =>
    token ? { kind: 'confirm' } : { kind: 'invalid', tried: false },
  );
  const pending = useRef(false);

  // Another invitation opened in this tab changes the fragment and loads nothing: the page does.
  useEffect(() => {
    const anew = () => {
      location.reload();
    };
    window.addEventListener('hashchange', anew);
    return () => {
      window.removeEventListener('hashchange', anew);
    };
  }, []);

  const submit = () => {
    if (!token || pending.current) return;
    pending.current = true;
    setState({ kind: 'opening' });
    void open(token).then(
      (joined) => {
        history.replaceState(null, '', location.pathname);
        if (joined?.signedIn) {
          clearPendingProposalDrafts();
          setState({ kind: 'redirecting' });
          location.replace(`/${joined.chapter.slug}/home`);
        } else if (joined) {
          try {
            localStorage.setItem(invitedTo, joined.chapter.slug);
          } catch {
            // Private browsing or full storage must not block showing the confirmation notice.
          }
          setState({ kind: 'joined', chapterName: joined.chapter.name });
        } else {
          setState({ kind: 'redirecting' });
          location.replace('/');
        }
      },
      (error: unknown) => {
        pending.current = false;
        const refusal = refusalOf(error);
        if (refusal === 'failed') {
          setState({ kind: 'failed' });
          return;
        }
        if (refusal === 'too-many-requests') {
          setState({ kind: 'too-many-requests' });
          return;
        }
        history.replaceState(null, '', location.pathname);
        setState({ kind: 'invalid', tried: true });
      },
    );
  };

  if (state.kind === 'failed') {
    return <CouldNotLoad takesKeyboard retry={submit} />;
  }
  if (state.kind === 'too-many-requests') {
    return (
      <Centred>
        <Notice
          takesKeyboard
          title={text.signIn.tooManyTitle}
          action={<Button {...oncePerGesture(submit)}>{text.load.retry}</Button>}
        >
          <p className="text-body-sm text-ink-soft">{text.signIn.waitAndRetry}</p>
        </Notice>
      </Centred>
    );
  }
  if (state.kind === 'joined' || state.kind === 'invalid') {
    const toSignIn = () => {
      location.assign('/');
    };
    const name = state.kind === 'joined' ? state.chapterName : undefined;
    return (
      <Centred>
        <Notice
          takesKeyboard={state.kind === 'joined' || state.tried}
          title={name ? invitationLinkWords.joined(name) : invitationLinkWords.oldInvitation}
          action={<Button onClick={toSignIn}>{invitationLinkWords.toSignIn}</Button>}
        >
          <p className="text-body-sm text-ink-soft">
            {name ? invitationLinkWords.signInToOpen(name) : invitationLinkWords.worksOnce}
          </p>
        </Notice>
      </Centred>
    );
  }
  const busy = state.kind === 'opening' || state.kind === 'redirecting';
  return (
    <Centred>
      <Notice
        title={invitationLinkWords.confirmTitle}
        action={
          <Button loading={busy} {...oncePerGesture(submit)}>
            {invitationLinkWords.confirmAction}
          </Button>
        }
      >
        <p className="text-body-sm text-ink-soft">{invitationLinkWords.confirmSays}</p>
      </Notice>
    </Centred>
  );
}
