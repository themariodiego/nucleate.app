import { can, type Me } from '@nucleate/shared';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, useAnswer } from './api';
import { text } from './text';
import { Button } from './ui/button';
import { Centred } from './ui/centred';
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
  action: ReactNode;
  takesKeyboard?: boolean;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (takesKeyboard) heading.current?.focus();
  }, [takesKeyboard]);
  return (
    // One column that is as wide as the card and no wider: a word too long for it, such as an
    // email address, breaks inside it and cannot widen the title, the button or the card.
    <div className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        {/* It can be given the keyboard, and is still not a stop for Tab. */}
        <h1
          ref={heading}
          tabIndex={takesKeyboard ? -1 : undefined}
          className="text-title sm:text-title-lg"
        >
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

function SignOut() {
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
 * A screen of one chapter, for one of its members. It asks who the person is there, and holds
 * every state before the answer: `waiting` while it is on its way, the way to sign in for nobody,
 * and plain words for a chapter that is not there for this person. Everything such a screen shows
 * comes from that one chapter's store.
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
  const signedOut = me.state === 'refused' && me.refusal === 'signed-out';
  useEffect(() => {
    if (signedOut) location.replace('/');
  }, [signedOut]);

  if (me.state === 'loading' || signedOut) return waiting;
  if (me.state === 'refused' && me.refusal === 'failed') return <CouldNotLoad retry={me.retry} />;
  if (me.state === 'refused') {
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
  return children(me.data);
}

// Room for two buttons, whoever is signed in: a lead has a second one, and the card of a member,
// or of somebody whose answer is still on its way, is as tall as a lead's.
const twoActions = 'grid grid-rows-2 gap-12';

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
            <div className={twoActions}>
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
      {({ member, chapter: { name } }) => (
        <Centred>
          <Notice
            title={text.home.title}
            action={
              <div className={twoActions}>
                {/* Left out for whoever would be refused: the one permissions function says who.
                    And where no invitation can be sent, which the page it leads to would only say. */}
                {__SIGN_IN_LINKS__ && can(member, 'invite') && (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      location.assign(`/${chapter}/invitations`);
                    }}
                  >
                    {text.home.invite}
                  </Button>
                )}
                <SignOut />
              </div>
            }
          >
            {/* Two lines are kept for the sentence, which is how many most names give it on any
                screen. A name can be an address of any length, and breaks inside the card. */}
            <p className="min-h-two-lines text-body break-words">
              {text.home.signedInAs(member.name, text.role[member.role], name)}
            </p>
            <p className="text-body-sm text-ink-soft">{text.home.toCome}</p>
          </Notice>
        </Centred>
      )}
    </ChapterScreen>
  );
}
