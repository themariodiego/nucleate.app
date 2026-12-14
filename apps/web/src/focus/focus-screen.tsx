import { focusLengths, focusLimits, type Focus, type FocusLength } from '@nucleate/shared/focus';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { requiresAccessCheck } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { focusWords, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Choice } from '../ui/choice';
import { Field } from '../ui/field';
import { keyboardIsOnPage, oncePerGesture } from '../ui/keyboard';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { PillChoice } from '../ui/pill-choice';
import { titleLink } from '../ui/title-link';
import { intoView } from '../ui/window';
import { focusApi } from './focus-api';
import { FocusWaiting } from './focus-waiting';
import { useFocus } from './use-focus';
import { WorkingNow } from './working-now';

const words = focusWords;

type LengthChoice = `${FocusLength}` | 'none';
const lengthOf = (choice: LengthChoice) =>
  focusLengths.find((minutes) => String(minutes) === choice) ?? null;
// The pills in the order they are offered: the lengths, shortest first, and then no limit.
const lengths = Object.fromEntries(
  Object.entries(words.lengths).map(([choice, name]) => [choice, { name }]),
) as Record<LengthChoice, { name: string }>;

/**
 * The form a session starts from: what the member is working on, in their own words or as one of
 * the tasks they hold, and for how long. Only what the server takes is sent: the words and the
 * task are read there by the same schema.
 */
function Composer({
  tasks,
  shown,
  starting,
  notSent,
  focusAt,
  onStart,
}: {
  tasks: Focus['tasks'];
  /** Whether the chapter sees what the member works on, as the server last said (story 7.3). */
  shown: boolean;
  starting: boolean;
  notSent: number;
  /** Monotonic request number from command palette Start a focus session: puts focus straight into the working field. */
  focusAt?: number | undefined;
  /** Starts the session, and answers whether the server refused it as it stood. */
  onStart: (session: {
    label: string | null;
    taskId: string | null;
    minutes: FocusLength | null;
    shown: boolean;
  }) => Promise<'refused' | undefined>;
}) {
  const [working, setWorking] = useState('');
  const [task, setTask] = useState('');
  const [length, setLength] = useState<LengthChoice>('25');
  const [missing, setMissing] = useState(0);
  // The task a refused start named: it is gone when the list that came with the refusal lacks it.
  const [refusedOn, setRefusedOn] = useState('');
  // What the line under the field said when the form was drawn, or last started from. The start
  // says it too, and the server starts nothing under a sentence that is no longer true.
  const [told, setTold] = useState(shown);
  const field = useRef<HTMLInputElement>(null);
  const focusedAt = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (focusAt === undefined || focusedAt.current === focusAt) return;
    focusedAt.current = focusAt;
    if (keyboardIsOnPage()) field.current?.focus();
  }, [focusAt]);
  const picked = tasks.some(({ id }) => id === task) ? task : '';
  const taskGone = refusedOn !== '' && tasks.every(({ id }) => id !== refusedOn);
  const seenChanged = told !== shown;
  // What a refused start is told: each thing that is no longer as the form said, both when both
  // changed at once; else that a start got no answer.
  const refusals = [taskGone && words.taskGone, seenChanged && words.seenChanged].filter(
    (said) => said !== false,
  );
  const said = refusals.length > 0 || notSent === 0 ? refusals : [words.notSent];

  async function start(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setRefusedOn('');
    if (working.trim() === '' && picked === '') {
      setMissing((count) => count + 1);
      field.current?.focus();
      return;
    }
    setTold(shown);
    const refused = await onStart({
      label: working.trim() === '' ? null : working,
      taskId: picked === '' ? null : picked,
      minutes: lengthOf(length),
      shown,
    });
    // Refused with no session to go to: the task is no longer held, or who sees the words changed.
    if (refused) setRefusedOn(picked);
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void start(event)}
      // Enter held down in a field sends the form again with every repeat: a repeat sends nothing,
      // so that a start refused under a sentence that changed is not followed by one unread.
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.repeat) event.preventDefault();
      }}
      className="grid grid-cols-1 gap-24"
    >
      <Field
        ref={field}
        name="working"
        label={words.working}
        maxLength={focusLimits.label}
        autoComplete="off"
        value={working}
        hint={words.seen(shown)}
        error={missing ? words.missing : undefined}
        errorNumber={missing}
        steady
        onChange={(event) => {
          setWorking(event.target.value);
          setMissing(0);
        }}
      />
      {tasks.length > 0 && (
        <Choice
          name="task"
          label={words.myTasks}
          value={picked}
          options={{ '': words.noTask, ...Object.fromEntries(tasks.map((t) => [t.id, t.title])) }}
          onChange={(id) => {
            setTask(id);
            setMissing(0);
          }}
        />
      )}
      <PillChoice
        name="length"
        label={words.length}
        value={length}
        options={lengths}
        even
        onChange={setLength}
      />
      <div className="grid grid-cols-1 justify-items-start gap-16">
        {/* A sentence can come to stand under this button the moment a start is refused: the
            second click of a double click or of two quick taps presses nothing. */}
        <Button type="submit" loading={starting} {...oncePerGesture()}>
          {words.start}
        </Button>
        {said.map((sentence) => (
          // Under the button, where a small window may not reach: brought into view as it comes.
          <p
            key={`${notSent} ${sentence}`}
            ref={intoView}
            role="alert"
            className="text-body-sm text-red-ink"
          >
            {sentence}
          </p>
        ))}
      </div>
    </form>
  );
}

/**
 * Whether a member held a task when their focus was last read in this tab, by chapter and member:
 * what the form's skeleton keeps room for. Before the first answer nothing says which form will
 * stand there, and the skeleton is the form without the tasks, the shorter of the two.
 */
const heldTasks = new Map<string, boolean>();

/**
 * The Focus place (story 7.1): where a session starts, and under the form who else in the chapter
 * is working now (story 7.3). A member who is in a session is taken to it, on whichever device
 * they started it.
 */
export function FocusScreen() {
  const { chapter, member } = useMe();
  const navigate = useNavigate();
  const startSession = useLocation({ select: ({ state }) => state.startSession });
  const heading = useTitleTakesKeyboard();
  const { view, retry, pending, notSent, change } = useFocus();
  // One id for what this form starts: a start that got no answer and is sent again is one session.
  const [id, setId] = useState(() => crypto.randomUUID());
  const inSession = view.kind === 'ready' && view.focus.session !== null;
  useEffect(() => {
    if (!inSession) return;
    void navigate({
      to: '/$chapter/session',
      params: { chapter: chapter.slug },
      state: { pressed: 'ifUnclaimed' },
      replace: true,
    });
  }, [chapter.slug, inSession, navigate]);
  const who = `${chapter.slug}/${member.id}`;
  useEffect(() => {
    if (view.kind === 'ready') heldTasks.set(who, view.focus.tasks.length > 0);
  }, [view, who]);
  if (view.kind === 'checking' || inSession)
    return <FocusWaiting tasks={heldTasks.get(who) ?? false} />;
  const headingProps = startSession !== undefined && view.kind === 'ready' ? undefined : heading;
  const form = (
    <Card className="grid grid-cols-1 gap-24">
      <h1 {...headingProps} className="text-title sm:text-title-lg">
        {text.places.focus.name}
      </h1>
      {view.kind === 'ready' ? (
        <Composer
          tasks={view.focus.tasks}
          shown={view.focus.shown}
          starting={pending === 'start'}
          notSent={notSent}
          focusAt={startSession}
          onStart={async (session) => {
            const result = await change('start', (slug, member) =>
              focusApi.start(slug, member, { id, ...session }),
            );
            if (result === 'refused') setId(crypto.randomUUID());
            return result === 'refused' ? result : undefined;
          }}
        />
      ) : view.kind === 'changed' || requiresAccessCheck(view.error) ? (
        <MemberChanged error={view.kind === 'refused' ? view.error : undefined} />
      ) : (
        <NotLoaded says={words.failed} retry={retry} />
      )}
    </Card>
  );
  // The way to the member's own week (story 7.4), and who is working now, stand under the form:
  // the list last, so that nothing above it moves as people start and stop.
  return (
    <>
      {form}
      {view.kind === 'ready' && (
        <Card className="grid grid-cols-1 gap-4">
          <h2>
            <Link
              to="/$chapter/week"
              params={{ chapter: chapter.slug }}
              state={{ pressed: true }}
              className={titleLink}
            >
              {words.week.title}
            </Link>
          </h2>
          <p className="text-body-sm text-ink-soft">{words.week.about}</p>
        </Card>
      )}
      {view.kind === 'ready' && <WorkingNow />}
    </>
  );
}
