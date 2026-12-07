import { focusAfter, type FocusSession } from '@nucleate/shared/focus';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useReducer, useRef, useState } from 'react';
import { requiresAccessCheck } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { focusWords, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { Orb } from '../ui/orb';
import { EndingCard, StoppedAsk, useRecordDraft } from './ending';
import { focusApi } from './focus-api';
import { SessionWaiting } from './focus-waiting';
import { SessionClock } from './session-clock';
import { sleptSince, untilNextSecond } from './session-time';
import { useFocus, type FocusChanges as Changes } from './use-focus';
import type { FocusRead } from './focus-api';

const words = focusWords;
type Reading = Pick<FocusRead, 'readAt' | 'readWall'>;

/**
 * Where the session stands now: what the server said when it was read, and what has passed on
 * this device since. While it runs, the screen is drawn again at each whole second of its count.
 * A device that slept has counted too little: the reading is then asked for again, once.
 */
function useSessionNow(
  session: FocusSession,
  { readAt, readWall }: Reading,
  readAgain: () => void,
) {
  const [now, setNow] = useState(readAt);
  const asked = useRef<number>(undefined);
  const { state, ms } = focusAfter(session, now - readAt);
  useEffect(() => {
    if (state !== 'running') return;
    const next = window.setTimeout(() => {
      const steady = performance.now();
      if (asked.current !== readAt && sleptSince(Date.now() - readWall, steady - readAt)) {
        asked.current = readAt;
        readAgain();
      }
      setNow(steady);
    }, untilNextSecond(ms));
    return () => {
      window.clearTimeout(next);
    };
  }, [state, ms, readAt, readWall, readAgain]);
  return { state, ms };
}

const intoView = (line: HTMLElement | null) => {
  line?.scrollIntoView({ block: 'nearest' });
};

/**
 * What a member is told when a change got no answer. It stands under the card and takes no room
 * of its own, so that the card, which is in the middle of the window, does not move when it comes.
 * Where the card fills the window the line is under its foot, so it is brought into view as it
 * comes, with room under it.
 */
const NotSent = ({ count }: { count: number }) =>
  count > 0 && (
    <p
      key={count}
      ref={intoView}
      role="alert"
      className="absolute inset-x-0 top-full py-16 text-center text-body-sm text-red-ink"
    >
      {words.notSent}
    </p>
  );

/**
 * The session itself (docs/DESIGN.md, section 5): one card with the orb, what the member is
 * working on, the time, and Pause and End, and nothing else. A session with a length counts down
 * to nought and then only ends; one with no limit counts up. End ends nothing yet: it leads to
 * the step that asks what got done (`onEnd`), whose buttons come to stand where these stood, as
 * these do after Keep going: each takes one press for a gesture.
 */
function RunningCard({
  session,
  state,
  ms,
  pending,
  change,
  onEnd,
}: {
  session: FocusSession;
  state: 'running' | 'paused' | 'complete';
  ms: number;
  onEnd: () => void;
} & Changes) {
  const heading = useTitleTakesKeyboard();
  const move = state === 'paused' ? 'resume' : 'pause';
  return (
    <Card className="grid grid-cols-1 justify-items-center gap-24 text-center">
      <p className="text-body-sm text-ink-soft">{words.states[state]}</p>
      <div className="w-1/2">
        <Orb variant="focus" />
      </div>
      <div className="grid w-full grid-cols-1 gap-8">
        <h1 {...heading} className="text-title wrap-anywhere sm:text-title-lg">
          {session.label}
        </h1>
        <SessionClock session={session} ms={ms} />
      </div>
      <div className="grid w-full grid-cols-2 gap-12">
        {state !== 'complete' && (
          <Button
            variant="secondary"
            loading={pending === move}
            aria-disabled={pending === 'end' || undefined}
            {...oncePerGesture(
              () =>
                void change(move, (chapter, member) =>
                  focusApi.move(chapter, member, session.id, move),
                ),
            )}
          >
            {words[move]}
          </Button>
        )}
        <div className={`grid ${state === 'complete' ? 'col-span-2' : ''}`}>
          <Button aria-disabled={pending !== undefined || undefined} {...oncePerGesture(onEnd)}>
            {words.end}
          </Button>
        </div>
      </div>
    </Card>
  );
}

/**
 * The card of a session as it stands now: the session itself, the step End leads to, or, once it
 * has stopped, the question. Its controls give way as the session moves on (Pause leaves when the
 * time is up, the whole card at End, at Keep going and when the session stops), so it is one
 * keyboard place: whatever had the keyboard, what now stands here takes it (docs/DESIGN.md,
 * section 4).
 */
function SessionCard({
  session,
  share,
  reading,
  readAgain,
  notSent,
  ...changes
}: {
  session: FocusSession;
  share: boolean;
  reading: Reading;
  readAgain: () => void;
  notSent: number;
} & Changes) {
  const { state, ms } = useSessionNow(session, reading, readAgain);
  // Whether the step End leads to stands in the card's place: End opens it, Keep going closes it.
  const [ending, turn] = useReducer((open: boolean) => !open, false);
  // What the member has said of the session outlives each card that asks for it.
  const said = useRecordDraft(session, share);
  const card = { session, said, ...changes };
  return (
    <KeyboardPlace>
      <div className="relative grid grid-cols-1">
        {state === 'stopped' ? (
          <StoppedAsk {...card} />
        ) : ending ? (
          <EndingCard {...card} state={state} ms={ms} onBack={turn} />
        ) : (
          <RunningCard {...card} state={state} ms={ms} onEnd={turn} />
        )}
        <NotSent count={notSent} />
      </div>
    </KeyboardPlace>
  );
}

/**
 * The session screen (story 7.1), which the shell draws with nothing around it. A member who is
 * in no session is taken to where one starts.
 */
export function SessionScreen() {
  const { chapter } = useMe();
  const navigate = useNavigate();
  const { view, retry, pending, notSent, change } = useFocus();
  const over = view.kind === 'ready' && view.focus.session === null;
  useEffect(() => {
    if (!over) return;
    void navigate({
      to: '/$chapter/$place',
      params: { chapter: chapter.slug, place: 'focus' },
      state: { pressed: 'ifUnclaimed' },
      replace: true,
    });
  }, [chapter.slug, navigate, over]);
  if (view.kind === 'checking' || over) return <SessionWaiting />;
  if (view.kind === 'ready' && view.focus.session)
    return (
      <SessionCard
        key={view.focus.session.id}
        session={view.focus.session}
        share={view.focus.share}
        reading={view}
        readAgain={retry}
        pending={pending}
        notSent={notSent}
        change={change}
      />
    );
  return (
    <Card className="grid grid-cols-1 gap-16">
      {view.kind === 'changed' || (view.kind === 'refused' && requiresAccessCheck(view.error)) ? (
        <MemberChanged error={view.kind === 'refused' ? view.error : undefined} heading />
      ) : (
        <>
          <h1 className="text-title sm:text-title-lg">{text.load.failed}</h1>
          <NotLoaded says={words.failed} retry={retry} />
        </>
      )}
    </Card>
  );
}
