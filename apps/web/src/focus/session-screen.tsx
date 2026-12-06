import { focusAfter, focusStopMinutes, type FocusSession } from '@nucleate/shared/focus';
import { useNavigate } from '@tanstack/react-router';
import { useEffect, useId, useState } from 'react';
import { requiresAccessCheck } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { focusWords, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Choice } from '../ui/choice';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { Orb } from '../ui/orb';
import { focusApi } from './focus-api';
import { SessionWaiting } from './focus-waiting';
import { clockOf, countsDown, secondsShown, untilNextSecond } from './session-time';
import { useFocus } from './use-focus';

const words = focusWords;
type Changes = Pick<ReturnType<typeof useFocus>, 'pending' | 'notSent' | 'change'>;

/**
 * Where the session stands now: what the server said when it was read, and what has passed on
 * this device since. While it runs, the screen is drawn again at each whole second of its count.
 */
function useSessionNow(session: FocusSession, readAt: number) {
  const [now, setNow] = useState(readAt);
  const { state, ms } = focusAfter(session, now - readAt);
  useEffect(() => {
    if (state !== 'running') return;
    const next = window.setTimeout(() => {
      setNow(performance.now());
    }, untilNextSecond(ms));
    return () => {
      window.clearTimeout(next);
    };
  }, [state, ms]);
  return { state, ms };
}

/** What a member says when a change got no answer. */
const NotSent = ({ count }: { count: number }) =>
  count > 0 && (
    <p key={count} role="alert" className="text-body-sm text-red-ink">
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
function StoppedAsk({ session, pending, notSent, change }: { session: FocusSession } & Changes) {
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
      <div className="grid grid-cols-1 justify-items-start gap-16">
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
        <NotSent count={notSent} />
      </div>
    </Card>
  );
}

/**
 * The session itself (docs/DESIGN.md, section 5): one card with the orb, what the member is
 * working on, the time, and Pause and End, and nothing else. A session with a length counts down
 * to nought and then only ends; one with no limit counts up.
 */
function SessionCard({
  session,
  readAt,
  pending,
  notSent,
  change,
}: { session: FocusSession; readAt: number } & Changes) {
  const heading = useTitleTakesKeyboard();
  const { state, ms } = useSessionNow(session, readAt);
  if (state === 'stopped')
    return <StoppedAsk session={session} pending={pending} notSent={notSent} change={change} />;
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
      <NotSent count={notSent} />
    </Card>
  );
}

/**
 * The session screen (story 7.1), which the shell draws with nothing around it. A member who is
 * in no session is taken to where one starts.
 */
export function SessionScreen() {
  const { chapter } = useMe();
  const navigate = useNavigate();
  const { view, retry, ...changes } = useFocus();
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
        readAt={view.readAt}
        {...changes}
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
