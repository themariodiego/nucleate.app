import {
  focusLimits,
  focusStopMinutes,
  isRecorded,
  recordDraftSchema,
  type FocusSession,
  type RecordDraft,
} from '@nucleate/shared/focus';
import { useId, useRef, useState } from 'react';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { focusWords as words } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Choice } from '../ui/choice';
import { sendOnEnter, TextArea } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { useToast } from '../ui/toast';
import { useStoredDraft } from '../use-comment-draft';
import { focusApi } from './focus-api';
import { SessionClock } from './session-clock';
import type { FocusChanges } from './use-focus';

// How a session ends (stories 7.1 and 7.2): the step End leads to, the question of a session that
// was left running for four hours, and what both end with.

/**
 * What the member has said of this session so far (story 7.2): the line, and the choice to share
 * once they have made one; until then it is as they last chose (`share`). Both are kept by the
 * card that lasts as long as the session, and in this tab for this member and this session, so
 * that Keep going, the four-hour question and a reload undo nothing said. What is shared cannot
 * be taken back, so a choice the member made is never made again for them. It goes when the
 * session has ended.
 */
export function useRecordDraft(session: FocusSession, share: boolean) {
  const { chapter, member } = useMe();
  // The draft has no submission id of its own: the session's id is in its key.
  const [draft, keep] = useStoredDraft<RecordDraft & { submissionId?: undefined }>(
    `focus-record:${chapter.slug}:${member.id}:${session.id}`,
    recordDraftSchema,
    (kept) => kept.done === '' && kept.share === undefined,
    'sessionStorage',
  );
  return {
    done: draft?.done ?? '',
    shared: draft?.share ?? share,
    say: (more: Partial<RecordDraft>) => {
      keep({ done: '', ...draft, ...more });
    },
    forget: () => {
      keep(undefined);
    },
  };
}
type Said = ReturnType<typeof useRecordDraft>;

/**
 * How both cards that end a session end it: with what the member said of it, once the line is
 * there, and a word on what became of it.
 */
function useEnding(session: FocusSession, said: Said, change: FocusChanges['change']) {
  const showToast = useToast();
  const [missing, setMissing] = useState(0);
  const line = useRef<HTMLTextAreaElement>(null);

  /**
   * Ends the session and says what became of it. One that is recorded needs its line first; one
   * that is not is ended with nothing. `workedMinutes` is the answer of a session that stopped.
   */
  async function end(recorded: boolean, workedMinutes?: number) {
    if (recorded && said.done.trim() === '') {
      setMissing((count) => count + 1);
      line.current?.focus();
      return;
    }
    const result = await change('end', (slug, as) =>
      focusApi.end(slug, as, session.id, {
        ...(workedMinutes !== undefined && { workedMinutes }),
        ...(recorded && { record: { done: said.done, share: said.shared } }),
      }),
    );
    if (result !== 'done') return;
    said.forget();
    showToast({
      message: words.ended[recorded ? (said.shared ? 'shared' : 'recorded') : 'short'],
    });
  }
  return { end, line, missing, setMissing, said };
}

/**
 * The line and the choice. The line is one line of words in a field that shows a long one whole,
 * and keeps the room of its error, so that the card does not move when the error comes. Under the
 * choice stands what sharing shows the chapter, so that it is chosen knowingly.
 */
function RecordFields({
  ending: { line, missing, setMissing, said },
  disabled = false,
  autoFocus = false,
}: {
  ending: ReturnType<typeof useEnding>;
  /** Nothing is asked of a session that will not be recorded. */
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const shows = useId();
  return (
    <div className="grid grid-cols-1 gap-16 text-left">
      <TextArea
        ref={line}
        lines={1}
        name="done"
        label={words.done}
        maxLength={focusLimits.done}
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        value={said.done}
        error={missing && !disabled ? words.doneMissing : undefined}
        errorNumber={missing}
        steady="line"
        onKeyDown={sendOnEnter}
        onChange={(event) => {
          said.say({ done: event.target.value });
          setMissing(0);
        }}
      />
      <div className="grid grid-cols-1">
        <label className="flex min-h-control w-fit items-center gap-12">
          <input
            type="checkbox"
            name="share"
            className="size-16 shrink-0 accent-ink"
            checked={said.shared}
            disabled={disabled}
            aria-describedby={shows}
            onChange={(event) => {
              said.say({ share: event.target.checked });
            }}
          />
          {words.share}
        </label>
        <p id={shows} className="text-body-sm text-ink-soft">
          {words.shareHint}
        </p>
      </div>
    </div>
  );
}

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
 * they choose, Save time cannot be used, and says why. With time worked it ends as every recorded
 * session does, with the line and the choice (story 7.2); with none it is not recorded, the card
 * says so, and asks neither.
 */
export function StoppedAsk({
  session,
  said,
  pending,
  change,
}: { session: FocusSession; said: Said } & FocusChanges) {
  const heading = useTitleTakesKeyboard();
  const ending = useEnding(session, said, change);
  const [answer, setAnswer] = useState('');
  const first = useId();
  const chosen = answer !== '';
  const minutes = Number(answer.slice(1));
  const recorded = !chosen || isRecorded(minutes * 60_000);
  return (
    <Card>
      <form
        noValidate
        className="grid grid-cols-1 gap-24"
        onSubmit={(event) => {
          event.preventDefault();
          if (chosen) void ending.end(recorded, minutes);
        }}
      >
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
          {/* It keeps its room once a time is chosen, so that what is under it does not move. */}
          <p
            id={first}
            className={`text-body-sm text-ink-soft ${chosen && recorded ? 'invisible' : ''}`}
          >
            {recorded ? words.stopped.first : words.stopped.noTime}
          </p>
        </div>
        <RecordFields ending={ending} disabled={!recorded} />
        <div className="grid grid-cols-1 justify-items-start">
          <Button
            type="submit"
            loading={pending === 'end'}
            aria-disabled={!chosen || undefined}
            aria-describedby={chosen ? undefined : first}
          >
            {words.stopped.save}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/**
 * The step End leads to (story 7.2), in the session card's place: the orb gives way to the
 * question, and what the member is working on and the time stay, since the session goes on until
 * End session is pressed and Keep going leads back to it (Back, where nothing keeps going: paused,
 * or with the time up). A session under five minutes is asked nothing: the card says that it will
 * not be recorded, which is then the member's to weigh. Such a step stays as it was opened: when
 * its session passes five minutes the sentence says so where it stands, nothing moves, and End
 * session then leads to the question, as End does. The buttons stand where Pause and End stood,
 * so each takes one press for a gesture.
 */
export function EndingCard({
  session,
  state,
  ms,
  said,
  pending,
  change,
  onBack,
}: {
  session: FocusSession;
  state: 'running' | 'paused' | 'complete';
  ms: number;
  said: Said;
  onBack: () => void;
} & FocusChanges) {
  const ending = useEnding(session, said, change);
  const recorded = isRecorded(ms);
  const [short, setShort] = useState(!recorded);
  return (
    <Card>
      <form
        noValidate
        className="grid grid-cols-1 gap-24 text-center"
        onSubmit={(event) => {
          event.preventDefault();
          if (short && recorded) setShort(false);
          else void ending.end(recorded);
        }}
      >
        <div className="grid grid-cols-1 gap-8">
          <p className="text-body-sm text-ink-soft">{words.states[state]}</p>
          <h1 className="text-title wrap-anywhere sm:text-title-lg">{session.label}</h1>
          <SessionClock session={session} ms={ms} />
        </div>
        {short ? (
          <p role="status">{recorded ? words.passedFive : words.tooShort}</p>
        ) : (
          <RecordFields ending={ending} autoFocus />
        )}
        <div className="grid grid-cols-2 gap-12">
          <Button
            variant="secondary"
            aria-disabled={pending === 'end' || undefined}
            {...oncePerGesture(onBack)}
          >
            {state === 'running' ? words.keepGoing : words.back}
          </Button>
          <Button type="submit" loading={pending === 'end'} {...oncePerGesture()}>
            {words.endSession}
          </Button>
        </div>
      </form>
    </Card>
  );
}
