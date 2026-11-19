import { useEffect, useState, type ReactNode } from 'react';
import { api, useAnswer } from './api';
import { text } from './text';
import { Button } from './ui/button';
import { Centred } from './ui/centred';
import { useToast } from './ui/toast';

/** A title, a line or two under it, and one button: what every state of these short screens is made of. */
function Notice({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action: ReactNode;
}) {
  return (
    <div className="grid gap-24">
      <div className="grid gap-8">
        <h1 className="text-title sm:text-title-lg">{title}</h1>
        {children}
      </div>
      {action}
    </div>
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
 * A chapter's home. For now it says who is signed in and in which chapter, and lets them sign out:
 * the real home screen is Epic 4's. Everything on it comes from that one chapter's store.
 */
export function HomeScreen({ chapter }: { chapter: string }) {
  const me = useAnswer(() => api.me(chapter));
  const signedOut = me.state === 'refused' && me.refusal === 'signed-out';
  useEffect(() => {
    if (signedOut) location.replace('/');
  }, [signedOut]);

  if (me.state === 'loading' || signedOut) {
    return (
      <Centred busy>
        {/* Shaped like what is coming, so that nothing jumps when it arrives. */}
        <div aria-hidden className="grid gap-24">
          <div className="grid gap-8">
            <div className="h-32 w-1/3 rounded-field bg-line" />
            <div className="h-24 rounded-field bg-line" />
            <div className="h-16 w-2/3 rounded-field bg-line" />
          </div>
          <div className="h-control rounded-control bg-line" />
        </div>
      </Centred>
    );
  }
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
  const { member } = me.data;
  return (
    <Centred>
      <Notice title={text.home.title} action={<SignOut />}>
        <p className="text-body">
          {text.home.signedInAs(member.name, text.role[member.role], me.data.chapter.name)}
        </p>
        <p className="text-body-sm text-ink-soft">{text.home.toCome}</p>
      </Notice>
    </Centred>
  );
}
