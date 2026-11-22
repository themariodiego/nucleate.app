import { useEffect, useState } from 'react';
import { api, useAnswer } from './api';
import { requestKept } from './connector/pending';
import { CouldNotLoad, Notice } from './home-screen';
import { SignInScreen } from './sign-in-screen';
import { text } from './text';
import { Button } from './ui/button';
import { Centred } from './ui/centred';

// A link works once, and React draws a screen twice while the app is developed: the token is sent
// once for each load of the page, however often the screen asks.
let opening: Promise<void> | undefined;

/**
 * Where a sign-in link leads: `/sign-in#<token>`. The token is in the fragment, the part of an
 * address a browser sends to no server. The screen takes it out of the address bar and hands it
 * over in a request of its own. A link that works signs this browser in, and the way in takes the
 * person on; one that does not says so, and leads back to the sign-in screen for a new one.
 */
export function SignInLinkScreen() {
  const [token] = useState(() => location.hash.slice(1));
  useEffect(() => {
    history.replaceState(null, '', location.pathname);
  }, []);
  const opened = useAnswer(() => (opening ??= api.openSignInLink(token)));
  const signedIn = opened.state === 'ready';
  useEffect(() => {
    if (signedIn) location.replace(requestKept() ?? '/');
  }, [signedIn]);

  if (opened.state === 'refused' && opened.refusal === 'failed') {
    const again = () => {
      opening = undefined;
      opened.retry();
    };
    return <CouldNotLoad retry={again} />;
  }
  if (opened.state === 'refused') {
    const toSignIn = () => {
      location.assign('/');
    };
    return (
      <Centred>
        <Notice
          title={text.signIn.oldLink}
          action={<Button onClick={toSignIn}>{text.signIn.newLink}</Button>}
        >
          <p className="text-body-sm text-ink-soft">{text.signIn.worksOnce}</p>
        </Notice>
      </Centred>
    );
  }
  return <SignInScreen waiting />;
}
