import { useEffect, useRef, useState } from 'react';
import { api, refusalOf } from './api';
import { requestKept } from './connector/pending';
import { proposalAfterSignIn } from './events/proposal-return';
import { CouldNotLoad, Notice } from './home-screen';
import { text } from './text';
import { Button } from './ui/button';
import { Centred } from './ui/centred';
import { oncePerGesture } from './ui/keyboard';

type LinkState =
  | { kind: 'confirm' }
  | { kind: 'opening' }
  | { kind: 'redirecting' }
  | { kind: 'failed' }
  | { kind: 'too-many-requests' }
  | { kind: 'invalid'; tried: boolean };

/**
 * Hands a link's token over. A link that no longer works is no news to somebody who is signed in,
 * as its owner is who opens it a second time: for them it counts as opened, and they go home.
 */
async function open(token: string): Promise<void> {
  try {
    await api.openSignInLink(token);
  } catch (refused) {
    const stillSignedIn = () =>
      api.session().then(
        () => true,
        () => false,
      );
    if (refusalOf(refused) !== 'not-found' || !(await stillSignedIn())) throw refused;
  }
}

/**
 * Where a sign-in link leads: `/sign-in#<token>`. The token is in the fragment, the part of an
 * address a browser sends to no server. Opening the page never consumes the token automatically
 * (so email link scanners that execute scripts cannot burn one-time links: question Q48).
 * Pressing the confirmation button sends the token, removes `#<token>` from the address bar once
 * the server answers, and redirects to the person's chapter (or pending consent/proposal). While
 * no answer came (network error or rate limit), the fragment stays in the address bar so trying
 * again or reloading works.
 */
export function SignInLinkScreen() {
  const [token] = useState(() => location.hash.slice(1));
  const [state, setState] = useState<LinkState>(() =>
    token ? { kind: 'confirm' } : { kind: 'invalid', tried: false },
  );
  const pending = useRef(false);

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
      () => {
        history.replaceState(null, '', location.pathname);
        setState({ kind: 'redirecting' });
        const consent = requestKept();
        if (consent) location.replace(consent);
        else
          void proposalAfterSignIn().then((destination) => {
            location.replace(destination ?? '/');
          });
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
  if (state.kind === 'invalid') {
    const toSignIn = () => {
      location.assign('/');
    };
    return (
      <Centred>
        <Notice
          takesKeyboard={state.tried}
          title={text.signIn.oldLink}
          action={<Button onClick={toSignIn}>{text.signIn.newLink}</Button>}
        >
          <p className="text-body-sm text-ink-soft">{text.signIn.worksOnce}</p>
        </Notice>
      </Centred>
    );
  }
  const busy = state.kind === 'opening' || state.kind === 'redirecting';
  return (
    <Centred>
      <Notice
        title={text.signIn.confirmTitle}
        action={
          <Button loading={busy} {...oncePerGesture(submit)}>
            {text.signIn.confirmAction}
          </Button>
        }
      >
        <p className="text-body-sm text-ink-soft">{text.signIn.confirmSays}</p>
      </Notice>
    </Centred>
  );
}
