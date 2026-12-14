import { useEffect, useState } from 'react';
import { api, refusalOf, useAnswer } from './api';
import { CouldNotLoad, invitedTo, Notice } from './home-screen';
import { SignInScreen } from './sign-in-screen';
import { invitationLinkWords, text } from './text';
import { Button } from './ui/button';
import { Centred } from './ui/centred';

// An invitation works once, and React draws a screen twice while the app is developed: the token
// is sent once for each load of the page, however often the screen asks.
let opening: ReturnType<typeof open> | undefined;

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
 * browser sends to no server, as a sign-in link's is (sign-in-link-screen.tsx), and taken out of
 * the address bar once the server has answered. Somebody the directory did not know until then
 * is signed in and taken to the chapter that invited them. Somebody it knew has become a member,
 * and is asked to sign in the usual way (question Q52). An invitation that no longer works says so, in words of its own.
 */
export function InvitationScreen() {
  const [token] = useState(() => location.hash.slice(1));
  const opened = useAnswer(() => (opening ??= open(token)));
  const lost = opened.state === 'refused' && opened.refusal === 'failed';
  const rateLimited = opened.state === 'refused' && opened.refusal === 'too-many-requests';
  const joined = opened.state === 'ready' ? opened.data : undefined;
  const answered = opened.state !== 'loading' && !lost && !rateLimited;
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
  useEffect(() => {
    if (!answered) return;
    history.replaceState(null, '', location.pathname);
    if (joined?.signedIn) location.replace(`/${joined.chapter.slug}/home`);
    else if (joined) localStorage.setItem(invitedTo, joined.chapter.slug);
    else if (opened.state === 'ready') location.replace('/');
  }, [answered, joined, opened.state]);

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
  // A member now and still to sign in, or an invitation that no longer works. Anything else is
  // on its way: to the server, to the chapter, or home.
  const name = joined && !joined.signedIn ? joined.chapter.name : undefined;
  if (!name && opened.state !== 'refused') return <SignInScreen waiting />;
  const toSignIn = () => {
    location.assign('/');
  };
  return (
    <Centred>
      <Notice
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
