import { focusAfter, focusStopMinutes, type FocusSession } from '@nucleate/shared/focus';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useId, useRef, useState } from 'react';
import { requiresAccessCheck } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { focusWords, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Choice } from '../ui/choice';
import { KeyboardPlace } from '../ui/keyboard-place';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { Orb } from '../ui/orb';
import { focusApi } from './focus-api';
import { SessionWaiting } from './focus-waiting';
import { clockOf, countsDown, secondsShown, sleptSince, untilNextSecond } from './session-time';
import { useFocus } from './use-focus';
import type { FocusRead } from './focus-api';

const words = focusWords;
type Changes = Pick<ReturnType<typeof useFocus>, 'pending' | 'change'>;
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

/**
 * What a member is told when a change got no answer. It stands under the card and takes no room
 * of its own, so that the card, which is in the middle of the window, does not move when it comes.
 */
const NotSent = ({ count }: { count: number }) =>
  count > 0 && (
    <p
      key={count}
      role="alert"
      className="absolute inset-x-0 top-full pt-16 text-center text-body-sm text-red-ink"
    >
      {words.notSent}
    </p>
  );

/** The answers to "How long did you really work?": every quarter of an hour up to four hours. */
const answers = Array.from({ length: focusStopMinutes / 15 + 1 }, (_, quarter) => quarter * 15);
// Named by their words' place, not by a number: a menu lists whole numbers first, whatever their order.
const offered: Record<string, string> = {
  '': words.stopped.choose,
  ...Object.fromEntries(answers.map((minutes) => [`m${minutes}`, words.stopped.worked(minutes)])),
};

/**
 * A session that was left running for four hours (story 7.1): it has stopped, and its member says
 * how long they really worked, which is the time kept for it. Nothing is assumed for them: until
 * they choose, Save time cannot be used, and says why.
 */
function StoppedAsk({ session, pending, change }: { session: FocusSession } & Changes) {
  const heading = useTitleTakesKeyboard();
  const [answer, setAnswer] = useState('');
  const first = useId();
  const chosen = answer !== '';
  return (
    <Card className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h1 {...heading} className="text-title sm:text-title-lg">
          {words.stopped.title}
        </h1>
        <p className="text-body-sm text-ink-soft">{words.stopped.why}</p>
      </div>
      <div className="grid grid-cols-1 gap-4">
        <p className="text-body-sm text-ink-soft">{words.stopped.on}</p>
        <p className="text-body wrap-anywhere">{session.label}</p>
      </div>
      <div className="grid grid-cols-1 gap-8">
        <Choice
          name="worked"
          label={words.stopped.really}
          value={answer}
          options={offered}
          onChange={setAnswer}
        />
        {/* It keeps its room once a time is chosen, so that the button under it does not move. */}
        <p id={first} className={`text-body-sm text-ink-soft ${chosen ? 'invisible' : ''}`}>
          {words.stopped.first}
        </p>
      </div>
      <div className="grid grid-cols-1 justify-items-start">
        <Button
          loading={pending === 'end'}
          aria-disabled={!chosen || undefined}
          aria-describedby={chosen ? undefined : first}
          onClick={() =>
            void change('end', (chapter, member) =>
              focusApi.end(chapter, member, session.id, { workedMinutes: Number(answer.slice(1)) }),
            )
          }
        >
          {words.stopped.save}
        </Button>
      </div>
    </Card>
  );
}

/**
 * The session itself (docs/DESIGN.md, section 5): one card with the orb, what the member is
 * working on, the time, and Pause and End, and nothing else. A session with a length counts down
 * to nought and then only ends; one with no limit counts up.
 */
function RunningCard({
  session,
  state,
  ms,
  pending,
  change,
}: { session: FocusSession; state: 'running' | 'paused' | 'complete'; ms: number } & Changes) {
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
        <p
          role="timer"
          aria-label={countsDown(session) ? words.timeLeft : words.timeWorked}
          className="text-display text-ink-soft tabular-nums"
        >
          {clockOf(secondsShown(session, ms))}
        </p>
      </div>
      <div className="grid w-full grid-cols-2 gap-12">
        {state !== 'complete' && (
          <Button
            variant="secondary"
            loading={pending === move}
            aria-disabled={pending === 'end' || undefined}
            onClick={() =>
              void change(move, (chapter, member) =>
                focusApi.move(chapter, member, session.id, move),
              )
            }
          >
            {words[move]}
          </Button>
        )}
        <div className={`grid ${state === 'complete' ? 'col-span-2' : ''}`}>
          <Button
            loading={pending === 'end'}
            aria-disabled={(pending !== undefined && pending !== 'end') || undefined}
            onClick={() =>
              void change('end', (chapter, member) => focusApi.end(chapter, member, session.id))
            }
          >
            {words.end}
          </Button>
        </div>
      </div>
    </Card>
  );
}

/**
 * The card of a session as it stands now: the session itself, or, once it has stopped, the
 * question. Its controls give way as the session moves on (Pause leaves when the time is up, the
 * whole card when the session stops), so it is one keyboard place: whatever had the keyboard,
 * what now stands here takes it (docs/DESIGN.md, section 4).
 */
function SessionCard({
  session,
  reading,
  readAgain,
  notSent,
  ...changes
}: { session: FocusSession; reading: Reading; readAgain: () => void; notSent: number } & Changes) {
  const { state, ms } = useSessionNow(session, reading, readAgain);
  return (
    <KeyboardPlace>
      <div className="relative grid grid-cols-1">
        {state === 'stopped' ? (
          <StoppedAsk session={session} {...changes} />
        ) : (
          <RunningCard session={session} state={state} ms={ms} {...changes} />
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
