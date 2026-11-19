import { useEffect } from 'react';
import { api, useAnswer } from './api';
import { CouldNotLoad, HomeScreen } from './home-screen';
import { SignInScreen } from './sign-in-screen';

/** The way in. A signed-in person goes on to their chapter's home; anyone else gets the sign-in screen. */
function Start() {
  const session = useAnswer(api.session);
  const [chapter] = session.state === 'ready' ? session.data.chapters : [];
  useEffect(() => {
    if (chapter) location.replace(`/${chapter.slug}/home`);
  }, [chapter]);

  if (session.state === 'refused' && session.refusal === 'failed') {
    return <CouldNotLoad retry={session.retry} />;
  }
  // Nothing stands in for the moment the answer takes, or the way to the chapter: the canvas alone.
  if (session.state === 'loading' || chapter) return null;
  return <SignInScreen />;
}

/** What an address shows: `/<chapter>/home` is that chapter's home, and everything else is the way in. */
export function App() {
  const [, chapter] = /^\/([^/]+)\/home\/?$/.exec(location.pathname) ?? [];
  return chapter ? <HomeScreen chapter={chapter} /> : <Start />;
}
