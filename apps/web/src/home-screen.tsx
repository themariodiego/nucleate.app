import { can, type Me, type OwnProfile } from '@nucleate/shared';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api, useAnswer } from './api';
import { FirstSignIn } from './profile/profile-screens';
import { text } from './text';
import { Button } from './ui/button';
import { Centred } from './ui/centred';
import { useToast } from './ui/toast';

/**
 * Whether the name step stood in front of this screen a moment ago. The step and its keyboard are
 * gone, so the screen that follows puts the keyboard on its title, as a notice that takes a
 * screen's place does.
 */
const AfterTheNameStep = createContext(false);

/**
 * What a screen of a chapter gives its title, so that the title takes the keyboard when the name
 * step stood in front of the screen a moment ago, and not otherwise.
 */
export function useTitleTakesKeyboard() {
  const after = useContext(AfterTheNameStep);
  const ref = useCallback(
    (title: HTMLHeadingElement | null) => {
      if (after) title?.focus();
    },
    [after],
  );
  return { ref, tabIndex: after ? -1 : undefined };
}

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
  action: ReactNode;
  takesKeyboard?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const afterTheStep = useContext(AfterTheNameStep);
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
 * Words that are on their way, as a grey bar along each line they will take. The words are the
 * screen's own, in their own type, so the bars take exactly their room. Nobody reads them here: they
 * are invisible, and a skeleton is hidden from screen readers.
 */
export function Bar({ children }: { children: string }) {
  return (
    <span className="rounded-field bg-line box-decoration-clone">
      <span className="invisible">{children}</span>
    </span>
  );
}

/** Shown when the server could not be asked. Nothing is guessed: the person can ask again. */
export function CouldNotLoad({ retry }: { retry: () => void }) {
  return (
    <Centred>
      <Notice title={text.load.failed} action={<Button onClick={retry}>{text.load.retry}</Button>}>
        <p className="text-body-sm text-ink-soft">{text.load.checkConnection}</p>
      </Notice>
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
 * What a screen of a chapter says when there is nothing there for this person: a chapter they are
 * not in, or a thing in their own chapter that is not there for them. One card for every case, so
 * that nothing tells them which it was.
 */
export function NothingHere() {
  const toStart = () => {
    location.assign('/');
  };
  return (
    <Centred>
      <Notice
        title={text.home.noChapterHere}
        action={<Button onClick={toStart}>{text.home.toYourChapter}</Button>}
      >
        <p className="text-body-sm text-ink-soft">{text.home.checkAddress}</p>
      </Notice>
    </Centred>
  );
}

/**
 * A screen of one chapter, for one of its members. It asks who the person is there, and holds
 * every state before the answer: `waiting` while it is on its way, the way to sign in for nobody,
 * and plain words for a chapter that is not there for this person. Everything such a screen shows
 * comes from that one chapter's store.
 *
 * A member who has not said their name in this chapter is asked it first, whichever of its screens
 * they open: until then the screen would name them by their address. Once it is saved, the screen
 * they came for, with the keyboard on its title (`useTitleTakesKeyboard`).
 */
export function ChapterScreen({
  chapter,
  waiting,
  children,
}: {
  chapter: string;
  waiting: ReactNode;
  children: (me: Me) => ReactNode;
}) {
  const me = useAnswer(() => api.me(chapter));
  const [saved, setSaved] = useState<OwnProfile>();
  const signedOut = me.state === 'refused' && me.refusal === 'signed-out';
  useEffect(() => {
    if (signedOut) location.replace('/');
  }, [signedOut]);

  if (me.state === 'loading' || signedOut) return waiting;
  if (me.state === 'refused' && me.refusal === 'failed') return <CouldNotLoad retry={me.retry} />;
  if (me.state === 'refused') return <NothingHere />;
  const member = saved ?? me.data.member;
  if (!member.name) return <FirstSignIn me={me.data} onSaved={setSaved} />;
  return (
    <AfterTheNameStep value={saved !== undefined}>
      {children({ ...me.data, member })}
    </AfterTheNameStep>
  );
}

// Room for three buttons, whoever is signed in: a lead has a third one, and the card of a member,
// or of somebody whose answer is still on its way, is as tall as a lead's.
const actions = 'grid grid-rows-3 gap-12';

/**
 * A chapter's home. For now it says who is signed in and in which chapter, leads a lead to the
 * chapter's invitations, and lets anybody sign out: the real home screen is Epic 4's, and the
 * ways from screen to screen are story 2.7's.
 */
export function HomeScreen({ chapter }: { chapter: string }) {
  const waiting = (
    <Centred busy>
      {/* The screen itself, with a bar for each line of its words: nothing moves when they arrive. */}
      <div aria-hidden>
        <Notice
          title={<Bar>{text.home.title}</Bar>}
          action={
            <div className={actions}>
              <div className="h-control rounded-control bg-line" />
            </div>
          }
        >
          <p className="min-h-two-lines rounded-field bg-line text-body" />
          <p className="text-body-sm">
            <Bar>{text.home.toCome}</Bar>
          </p>
        </Notice>
      </div>
    </Centred>
  );
  return (
    <ChapterScreen chapter={chapter} waiting={waiting}>
      {({ member, chapter: { slug, name } }) => {
        const go = (screen: string) => () => {
          location.assign(`/${slug}/${screen}`);
        };
        return (
          <Centred>
            <Notice
              title={text.home.title}
              action={
                <div className={actions}>
                  {/* Left out for whoever would be refused: the one permissions function says who.
                      And where no invitation can be sent, which the page it leads to would only say. */}
                  {__SIGN_IN_LINKS__ && can(member, 'invite') && (
                    <Button variant="secondary" onClick={go('invitations')}>
                      {text.home.invite}
                    </Button>
                  )}
                  <Button variant="secondary" onClick={go('profile')}>
                    {text.home.profile}
                  </Button>
                  <SignOut />
                </div>
              }
            >
              {/* Two lines are kept for the sentence, which is how many most names give it on any
                  screen. A name of any length breaks inside the card. */}
              <p className="min-h-two-lines text-body break-words">
                {text.home.signedInAs(member.name, text.role[member.role], name)}
              </p>
              <p className="text-body-sm text-ink-soft">{text.home.toCome}</p>
            </Notice>
          </Centred>
        );
      }}
    </ChapterScreen>
  );
}
