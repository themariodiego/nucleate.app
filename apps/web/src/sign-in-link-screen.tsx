import { useEffect, useState } from 'react';
import { api, refusalOf, useAnswer } from './api';
import { requestKept } from './connector/pending';
import { proposalAfterSignIn } from './events/proposal-return';
import { CouldNotLoad, Notice } from './home-screen';
import { SignInScreen } from './sign-in-screen';
import { text } from './text';
import { Button } from './ui/button';
import { Centred } from './ui/centred';

// A link works once, and React draws a screen twice while the app is developed: the token is sent
// once for each load of the page, however often the screen asks.
let opening: Promise<void> | undefined;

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
 * address a browser sends to no server. The screen hands it over in a request of its own, and
 * takes it out of the address bar once the server has answered. A link that works signs this
 * browser in, and the way in takes the person on; one that does not says so, and leads back to
 * the sign-in screen for a new one. While no answer came, the link is still in the address: it is
 * not spent, and loading the page again tries it again.
 */
export function SignInLinkScreen() {
  const [token] = useState(() => location.hash.slice(1));
  const opened = useAnswer(() => (opening ??= open(token)));
  const signedIn = opened.state === 'ready';
  const lost = opened.state === 'refused' && opened.refusal === 'failed';
  const rateLimited = opened.state === 'refused' && opened.refusal === 'too-many-requests';
  const answered = opened.state !== 'loading' && !lost && !rateLimited;
  useEffect(() => {
    if (answered) history.replaceState(null, '', location.pathname);
  }, [answered]);
  useEffect(() => {
    if (!signedIn) return;
    const consent = requestKept();
    if (consent) location.replace(consent);
    else
      void proposalAfterSignIn().then((destination) => {
        location.replace(destination ?? '/');
      });
  }, [signedIn]);

  if (lost || rateLimited) {
    const again = () => {
      opening = undefined;
      opened.retry();
    };
    if (rateLimited) {
      return (
        <Centred>
          <Notice
            title={text.signIn.tooManyTitle}
            action={<Button onClick={again}>{text.load.retry}</Button>}
          >
            <p className="text-body-sm text-ink-soft">{text.signIn.waitAndRetry}</p>
          </Notice>
        </Centred>
      );
    }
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
