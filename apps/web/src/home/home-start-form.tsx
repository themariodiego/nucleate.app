import { focusLimits } from '@nucleate/shared/focus';
import type { HomeSnapshot } from '@nucleate/shared/home';
import { Link, useNavigate } from '@tanstack/react-router';
import { useId, useRef, useState, type RefObject, type SubmitEvent } from 'react';
import { requiresAccessCheck } from '../api';
import { useMe } from '../shell/chapter';
import { homeWords } from '../text';
import { Button } from '../ui/button';
import { Field } from '../ui/field';
import { oncePerGesture } from '../ui/keyboard';
import { intoView } from '../ui/window';
import type { useMemberRows } from '../use-member-rows';

const words = homeWords;
const defaultSessionMinutes = 25 as const;

type LoadedHome = ReturnType<typeof useMemberRows<HomeSnapshot>>;

const taskChipLook = (selected: boolean) =>
  `inline-flex min-h-control-dense max-w-full min-w-0 cursor-pointer items-center rounded-control border px-16 py-8 text-left text-body-sm wrap-anywhere ease-brand select-none motion-safe:transition motion-safe:duration-fast motion-safe:enabled:active:scale-pressed ${
    selected
      ? 'border-transparent bg-ink text-surface enabled:hover:bg-ink-hover enabled:active:bg-ink-soft forced-colors:underline forced-colors:decoration-2'
      : 'border-line-strong bg-surface text-ink enabled:hover:bg-line enabled:active:border-ink enabled:active:bg-line'
  }`;

/**
 * Start session form rendered inside Home's hero card (AC1): asks what the member is working on,
 * offers held in-progress tasks as one-click choices, and honours the `showWorking` visibility
 * guard before starting a 25-minute focus session.
 */
export function HomeStartForm({
  snapshot,
  loaded,
  workingInputRef,
  openSessionRef,
}: {
  snapshot: HomeSnapshot;
  loaded: LoadedHome;
  workingInputRef: RefObject<HTMLInputElement | null>;
  openSessionRef: RefObject<HTMLAnchorElement | null>;
}) {
  const { chapter, member } = useMe();
  const navigate = useNavigate();
  const tasksLabelId = useId();
  const [working, setWorking] = useState('');
  const [pickedTask, setPickedTask] = useState('');
  const [missing, setMissing] = useState(0);
  const [starting, setStarting] = useState(false);
  const [notSent, setNotSent] = useState(0);
  const [refusedOn, setRefusedOn] = useState('');
  const [id, setId] = useState(() => crypto.randomUUID());
  const busy = useRef(false);

  const tasks = snapshot.heldTasks;
  const shown = snapshot.shown;
  const [told, setTold] = useState(shown);

  const picked = tasks.some(({ id: taskId }) => taskId === pickedTask) ? pickedTask : '';
  const taskGone = refusedOn !== '' && tasks.every(({ id: taskId }) => taskId !== refusedOn);
  const seenChanged = told !== shown;
  const refusals: string[] = [taskGone && words.taskGone, seenChanged && words.seenChanged].filter(
    (said) => said !== false,
  );
  const alerts = refusals.length > 0 || notSent === 0 ? refusals : [words.notSent];

  if (snapshot.session !== null) {
    return (
      <div className="grid grid-cols-1 gap-16 border-t border-line pt-24">
        <div className="grid grid-cols-1 gap-4">
          <p className="text-body-sm text-ink-soft">{words.activeSession}</p>
          <p className="text-body break-words">{snapshot.session.label}</p>
        </div>
        <div className="justify-self-start">
          <Link
            ref={openSessionRef}
            to="/$chapter/session"
            params={{ chapter: chapter.slug }}
            state={{ pressed: 'ifUnclaimed' }}
            className="inline-flex h-control items-center justify-center rounded-control bg-ink px-24 text-body text-surface ease-brand hover:bg-ink-hover active:bg-ink-soft motion-safe:transition motion-safe:duration-fast motion-safe:active:scale-pressed"
          >
            {words.openSession}
          </Link>
        </div>
      </div>
    );
  }

  async function start(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    setRefusedOn('');
    if (working.trim() === '' && picked === '') {
      setMissing((count) => count + 1);
      workingInputRef.current?.focus();
      return;
    }
    busy.current = true;
    setStarting(true);
    setNotSent(0);
    setTold(shown);
    try {
      const ticket =
        loaded.guard.ticket() ??
        ((await loaded.guard.verifyNow()) ? loaded.guard.ticket() : undefined);
      if (!ticket) return;
      const { focusApi } = await import('../focus/focus-api');
      try {
        await focusApi.start(chapter.slug, member.id, {
          id,
          label: working.trim() === '' ? null : working,
          taskId: picked === '' ? null : picked,
          minutes: defaultSessionMinutes,
          shown,
        });
        if (!ticket.current()) return;
        void navigate({
          to: '/$chapter/session',
          params: { chapter: chapter.slug },
          state: { pressed: 'ifUnclaimed' },
        });
      } catch (error) {
        const stands = await focusApi.stands(error).catch(() => undefined);
        if (stands) {
          if (!ticket.current()) return;
          setId(crypto.randomUUID());
          ticket.update({
            memberId: stands.memberId,
            data: {
              ...snapshot,
              session: stands.data.focus.session,
              heldTasks: stands.data.focus.tasks,
              shown: stands.data.focus.shown,
            },
          });
          if (stands.data.focus.session !== null) {
            void navigate({
              to: '/$chapter/session',
              params: { chapter: chapter.slug },
              state: { pressed: 'ifUnclaimed' },
            });
            return;
          }
          setRefusedOn(picked);
          loaded.refresh();
          return;
        }
        if (requiresAccessCheck(error)) {
          loaded.guard.deny(error);
        } else if (ticket.current()) {
          setNotSent((count) => count + 1);
        }
      }
    } finally {
      busy.current = false;
      setStarting(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => void start(event)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' && event.repeat) event.preventDefault();
      }}
      className="grid grid-cols-1 gap-24 border-t border-line pt-24"
    >
      <Field
        ref={workingInputRef}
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
        <div role="group" aria-labelledby={tasksLabelId} className="grid grid-cols-1 gap-8">
          <p id={tasksLabelId} className="text-body-sm text-ink-soft">
            {words.heldTasks}
          </p>
          <div className="flex flex-wrap gap-8">
            {tasks.map((task) => {
              const selected = picked === task.id;
              return (
                <button
                  key={task.id}
                  type="button"
                  aria-pressed={selected}
                  className={taskChipLook(selected)}
                  onClick={() => {
                    setPickedTask(selected ? '' : task.id);
                    setMissing(0);
                  }}
                >
                  {task.title}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="grid grid-cols-1 justify-items-start gap-16">
        <Button type="submit" loading={starting} {...oncePerGesture()}>
          {words.start}
        </Button>
        {alerts.map((sentence) => (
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
