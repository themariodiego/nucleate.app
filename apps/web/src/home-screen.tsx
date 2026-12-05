import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { reportMemberRefusal } from './notifications/recipient-check';
import { api, useAnswer } from './api';
import { useRecipient } from './notifications/use-recipient';
import { OnboardingCard } from './onboarding-card';
import { FeedCard } from './feed/feed-card';
import { NotificationsCard } from './notifications/notifications-card';
import { TitleTakesKeyboard, useMe } from './shell/chapter';
import { PlaceScreen } from './shell/places';
import { text } from './text';
import { Button } from './ui/button';
import { Centred } from './ui/centred';
import { giveKeyboardTo } from './ui/keyboard';
import { useToast } from './ui/toast';

/**
 * A title, a line or two under it, and one button: what every state of these short screens is made of.
 *
 * `takesKeyboard` is for a notice that takes the place of a screen while the keyboard was on a
 * control of that screen, which is then gone: the keyboard is put on the title, from where Tab
 * goes on to the button. Without it the keyboard would be left on the page behind everything.
 */
export function Notice({
  title,
  children,
  action,
  takesKeyboard = false,
}: {
  title: ReactNode;
  children: ReactNode;
  action?: ReactNode;
  takesKeyboard?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const afterTheStep = useContext(TitleTakesKeyboard);
  const takes = takesKeyboard || afterTheStep;
  useEffect(() => {
    if (takes) heading.current?.focus();
  }, [takes]);
  return (
    // One column that is as wide as the card and no wider: a word too long for it, such as an
    // email address, breaks inside it and cannot widen the title, the button or the card.
    <div className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        {/* It can be given the keyboard, and is still not a stop for Tab. */}
        <h1 ref={heading} tabIndex={takes ? -1 : undefined} className="text-title sm:text-title-lg">
          {title}
        </h1>
        {children}
      </div>
      {action}
    </div>
  );
}

/**
 * What a screen says when the server could not be asked. Nothing is guessed: the person can ask
 * again. Try again leaves the keyboard on the main content of the screen that asks once more, and
 * not on nothing.
 */
export function CouldNotLoadNotice({ retry }: { retry: () => void }) {
  const again = () => {
    retry();
    // Once the screen that asks again is drawn: on the way in that is a screen of its own.
    requestAnimationFrame(() => {
      giveKeyboardTo(null);
    });
  };
  return (
    <Notice title={text.load.failed} action={<Button onClick={again}>{text.load.retry}</Button>}>
      <p className="text-body-sm text-ink-soft">{text.load.checkConnection}</p>
    </Notice>
  );
}

/** A screen of one card that could not be loaded. */
export function CouldNotLoad({ retry }: { retry: () => void }) {
  return (
    <Centred>
      <CouldNotLoadNotice retry={retry} />
    </Centred>
  );
}

/** Signs the person out, and takes them to the way in. */
export function SignOut() {
  const [leaving, setLeaving] = useState(false);
  const showToast = useToast();
  const signOut = () => {
    setLeaving(true);
    api.signOut().then(
      // Replaced, not added: the Back button must not lead to a screen of the session that ended.
      () => {
        location.replace('/');
      },
      () => {
        setLeaving(false);
        showToast({ message: text.home.stillSignedIn });
      },
    );
  };
  return (
    <Button variant="secondary" loading={leaving} onClick={signOut}>
      {text.home.signOut}
    </Button>
  );
}

/**
 * What a screen of a chapter says when there is nothing there for this person, with a way to their
 * own chapter. One card for every case of a screen, so that nothing tells them which it was: by
 * default a chapter they are not in; a screen that shows one thing of a chapter has words that are
 * true inside one's own chapter too. Somebody who is in no chapter at all, such as a member a
 * lead removed or paused, is told so and offered Sign out: a way to their chapter would lead
 * nowhere. The button's room is kept while that is asked.
 */
export function NothingHere({
  title = text.home.noChapterHere,
  says = text.home.checkAddress,
}: {
  title?: string;
  says?: string;
}) {
  const session = useAnswer(api.session);
  const inNone = session.state === 'ready' && session.data.chapters.length === 0;
  const toStart = () => {
    location.assign('/');
  };
  const action =
    session.state === 'loading' ? (
      <div className="h-control" />
    ) : inNone ? (
      <SignOut />
    ) : (
      <Button onClick={toStart}>{text.home.toYourChapter}</Button>
    );
  return (
    <Centred>
      <Notice title={title} action={action}>
        <p className="text-body-sm text-ink-soft">{inNone ? text.noChapter.says : says}</p>
      </Notice>
    </Centred>
  );
}

/**
 * A chapter's home: who is signed in and in which chapter, what will be here, under it what the
 * member has been told (story 3.3), and under that the chapter's finished work with the member's
 * own XP (story 3.5). The real home screen is Epic 4's.
 */
const readFeed = async (chapter: string, memberId: string) => ({
  memberId,
  data: await api.feed(chapter, memberId),
});
export function HomeScreen() {
  const { member, chapter } = useMe();
  const feed = useRecipient(chapter.slug, member.id, readFeed);
  const latest = useRef(0);
  const steps = useAnswer(async () => {
    const request = ++latest.current;
    const current = feed.guard.currentVisit();
    try {
      return await api.onboarding(chapter.slug, member.id);
    } catch (error) {
      reportMemberRefusal(
        chapter.slug,
        member.id,
        error,
        () => request === latest.current && current(),
        true,
      );
      throw error;
    }
  });
  const finished =
    steps.state === 'ready' && steps.data.length > 0 && steps.data.every((step) => step.done);
  return (
    <>
      <PlaceScreen place="home">
        {/* Two lines are kept for the sentence, which is how many most names give it on any screen,
            and the card waits with them (apps/web/src/shell/chapter-shell.tsx). A name of any
            length breaks inside the card. */}
        <p className="min-h-two-lines text-body break-words">
          {text.home.signedInAs(member.name, text.role[member.role], chapter.name)}
        </p>
      </PlaceScreen>
      <OnboardingCard
        key={`${chapter.slug}:${member.id}`}
        result={steps}
        currentVisit={feed.guard.currentVisit}
      />
      <NotificationsCard refreshSteps={steps.refresh} refreshFeed={feed.refresh} />
      <FeedCard key={member.id} onboarded={finished} loaded={feed} />
    </>
  );
}
