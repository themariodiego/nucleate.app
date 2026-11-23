import { useEffect } from 'react';
import { api, useAnswer } from './api';
import { ConsentScreen } from './connector/consent-screen';
import { requestKept } from './connector/pending';
import { CouldNotLoad, HomeScreen } from './home-screen';
import { InvitationScreen, invitedTo } from './invitation-screen';
import { InvitationsScreen } from './invitations/invitations-screen';
import { PersonScreen, ProfileScreen } from './profile/profile-screens';
import { SignInLinkScreen } from './sign-in-link-screen';
import { SignInScreen } from './sign-in-screen';

/**
 * The way in. A signed-in person goes on to their chapter's home, or back to the request to connect
 * that they signed in for; anyone else gets the sign-in screen.
 */
function Start() {
  const session = useAnswer(api.session);
  const chapters = session.state === 'ready' ? session.data.chapters : undefined;
  useEffect(() => {
    const [first] = chapters ?? [];
    if (!first) return;
    // The chapter that last invited this person in this browser, once, or their first by name.
    const invited = chapters?.find(({ slug }) => slug === localStorage.getItem(invitedTo));
    localStorage.removeItem(invitedTo);
    location.replace(requestKept() ?? `/${(invited ?? first).slug}/home`);
  }, [chapters]);

  if (session.state === 'refused' && session.refusal === 'failed') {
    return <CouldNotLoad retry={session.retry} />;
  }
  // Signed out, the sign-in screen. While the answer is on its way, and on the way to the chapter,
  // it waits: the logo and an empty card. A signed-in person who is in no chapter gets the
  // sign-in screen too. Only the local app can hold such a person today: somebody who joined a
  // demo chapter by invitation, after a reset of the demo data. Their screen comes with the story
  // in which a lead can remove a member (carried in docs/STATE.md).
  return <SignInScreen waiting={session.state === 'loading' || Boolean(chapters?.length)} />;
}

/**
 * What an address shows: `/<chapter>/home` is that chapter's home, `/<chapter>/invitations` its
 * invitations, `/<chapter>/profile` the signed-in member's profile there and
 * `/<chapter>/people/<id>` another member's; `/authorize` is where an app such as Claude sends a
 * person to approve its access, `/sign-in` is where a sign-in link leads and `/invitation` where an
 * invitation's does, and everything else is the way in.
 */
export function App() {
  if (location.pathname === '/authorize') return <ConsentScreen />;
  if (location.pathname === '/sign-in') return <SignInLinkScreen />;
  if (location.pathname === '/invitation') return <InvitationScreen />;
  const [, chapter, screen, id] =
    /^\/([^/]+)\/(home|invitations|profile|people\/([^/]+))\/?$/.exec(location.pathname) ?? [];
  if (!chapter) return <Start />;
  if (id) return <PersonScreen chapter={chapter} id={id} />;
  if (screen === 'profile') return <ProfileScreen chapter={chapter} />;
  return screen === 'home' ? (
    <HomeScreen chapter={chapter} />
  ) : (
    <InvitationsScreen chapter={chapter} />
  );
}
