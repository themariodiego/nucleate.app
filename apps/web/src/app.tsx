import { useEffect } from 'react';
import { api, useAnswer } from './api';
import { ConsentScreen } from './connector/consent-screen';
import { requestKept } from './connector/pending';
import { CouldNotLoad, HomeScreen } from './home-screen';
import { SignInLinkScreen } from './sign-in-link-screen';
import { SignInScreen } from './sign-in-screen';

/**
 * The way in. A signed-in person goes on to their chapter's home, or back to the request to connect
 * that they signed in for; anyone else gets the sign-in screen.
 */
function Start() {
  const session = useAnswer(api.session);
  const [chapter] = session.state === 'ready' ? session.data.chapters : [];
  useEffect(() => {
    if (chapter) location.replace(requestKept() ?? `/${chapter.slug}/home`);
  }, [chapter]);

  if (session.state === 'refused' && session.refusal === 'failed') {
    return <CouldNotLoad retry={session.retry} />;
  }
  // Signed out, the sign-in screen. While the answer is on its way, and on the way to the chapter,
  // it waits: the logo and an empty card. A signed-in person who is in no chapter would get the
  // sign-in screen too: nobody can be that before invitations exist (Epic 2), and the story that
  // makes it possible gives it a screen.
  return <SignInScreen waiting={session.state === 'loading' || Boolean(chapter)} />;
}

/**
 * What an address shows: `/<chapter>/home` is that chapter's home, `/authorize` is where an app
 * such as Claude sends a person to approve its access, `/sign-in` is where a sign-in link leads,
 * and everything else is the way in.
 */
export function App() {
  if (location.pathname === '/authorize') return <ConsentScreen />;
  if (location.pathname === '/sign-in') return <SignInLinkScreen />;
  const [, chapter] = /^\/([^/]+)\/home\/?$/.exec(location.pathname) ?? [];
  return chapter ? <HomeScreen chapter={chapter} /> : <Start />;
}
