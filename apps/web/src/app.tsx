import { useEffect } from 'react';
import { api, useAnswer } from './api';
import { ConsentScreen } from './connector/consent-screen';
import { requestKept } from './connector/pending';
import { CouldNotLoad, HomeScreen, Notice, SignOut } from './home-screen';
import { InvitationScreen, invitedTo } from './invitation-screen';
import { InvitationsScreen } from './invitations/invitations-screen';
import { PeopleScreen } from './people/people-screen';
import { PersonScreen, ProfileScreen } from './profile/profile-screens';
import { SignInLinkScreen } from './sign-in-link-screen';
import { SignInScreen } from './sign-in-screen';
import { text } from './text';
import { Centred } from './ui/centred';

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
  // Signed in and in no chapter: removed or paused by a lead, or a person of the local app who
  // joined a demo chapter that a reset loaded again without them. They can only sign out.
  if (chapters?.length === 0) {
    return (
      <Centred>
        <Notice title={text.noChapter.title} action={<SignOut />}>
          <p className="text-body-sm text-ink-soft">{text.noChapter.says}</p>
        </Notice>
      </Centred>
    );
  }
  // Signed out, the sign-in screen. While the answer is on its way, and on the way to the chapter,
  // it waits: the logo and an empty card.
  return <SignInScreen waiting={session.state === 'loading' || Boolean(chapters?.length)} />;
}

/**
 * What an address shows: `/<chapter>/home` is that chapter's home, `/<chapter>/invitations` its
 * invitations, `/<chapter>/profile` the signed-in member's profile there, `/<chapter>/people`
 * everybody in it and `/<chapter>/people/<id>` another member; `/authorize` is where an app such as Claude sends a
 * person to approve its access, `/sign-in` is where a sign-in link leads and `/invitation` where an
 * invitation's does, and everything else is the way in.
 */
export function App() {
  if (location.pathname === '/authorize') return <ConsentScreen />;
  if (location.pathname === '/sign-in') return <SignInLinkScreen />;
  if (location.pathname === '/invitation') return <InvitationScreen />;
  const [, chapter, screen, id] =
    /^\/([^/]+)\/(home|invitations|profile|people|people\/([^/]+))\/?$/.exec(location.pathname) ??
    [];
  if (!chapter) return <Start />;
  if (id) return <PersonScreen chapter={chapter} id={id} />;
  if (screen === 'people') return <PeopleScreen chapter={chapter} />;
  if (screen === 'profile') return <ProfileScreen chapter={chapter} />;
  return screen === 'home' ? (
    <HomeScreen chapter={chapter} />
  ) : (
    <InvitationsScreen chapter={chapter} />
  );
}
