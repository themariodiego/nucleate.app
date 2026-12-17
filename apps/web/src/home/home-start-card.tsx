import { focusLimits } from '@nucleate/shared/focus';
import type { HomeSnapshot } from '@nucleate/shared/home';
import { Link, useNavigate } from '@tanstack/react-router';
import { useId, useRef, useState, type RefObject, type SubmitEvent } from 'react';
import { refusalOf, requiresAccessCheck } from '../api';
import { dismissRelease, readDismissedRelease } from '../pwa/last-place';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { startSessionWaiting, whatsNewWaiting } from '../shell/home-waiting';
import { homeWords, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Field } from '../ui/field';
import { giveKeyboardTo, oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { NotLoaded } from '../ui/not-loaded';
import { VerifiedPanel } from '../ui/verified-panel';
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
function HomeStartForm({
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
  // Local override populated immediately on a 409 conflict before the background Home refresh lands.
  const [override, setOverride] = useState<{
    tasks: HomeSnapshot['heldTasks'];
    shown: boolean;
  }>();
  const busy = useRef(false);

  const tasks = override?.tasks ?? snapshot.heldTasks;
  const shown = override?.shown ?? snapshot.shown;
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
            className="inline-flex h-control items-center justify-center rounded-control bg-ink px-24 text-body text-surface ease-brand hover:bg-ink-hover active:bg-ink-soft motion-safe:transition motion-safe:duration-fast"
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
          if (stands.data.focus.session !== null) {
            void navigate({
              to: '/$chapter/session',
              params: { chapter: chapter.slug },
              state: { pressed: 'ifUnclaimed' },
            });
            return;
          }
          setOverride({ tasks: stands.data.focus.tasks, shown: stands.data.focus.shown });
          setRefusedOn(picked);
          loaded.refresh();
          return;
        }
        if (refusalOf(error) === 'failed' || refusalOf(error) === 'unusable') {
          if (ticket.current()) setNotSent((count) => count + 1);
        } else if (requiresAccessCheck(error)) {
          loaded.guard.deny(error);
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

/**
 * Home's top card (Card 0): title, identity line, one calm dismissible What's new line (AC4),
 * and the Start session prompt with held tasks (AC1).
 */
export function HomeStartCard({ loaded }: { loaded: LoadedHome }) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const [dismissedVersion, setDismissedVersion] = useState<string | null>(() =>
    readDismissedRelease(chapter.slug, member.id),
  );
  const whatsNewRef = useRef<HTMLDivElement>(null);
  const workingInputRef = useRef<HTMLInputElement>(null);
  const openSessionRef = useRef<HTMLAnchorElement>(null);

  const snapshot = loaded.state === 'ready' ? loaded.data : undefined;
  const latestRelease = snapshot?.latestRelease ?? null;
  const showWhatsNew = latestRelease !== null && dismissedVersion !== latestRelease.version;
  const showWhatsNewSkeleton = loaded.state === 'loading' && dismissedVersion === null;

  function onDismiss() {
    if (!latestRelease) return;
    restOfGestureGoesNowhere();
    const active = document.activeElement;
    const focusInside = Boolean(active && whatsNewRef.current?.contains(active));
    dismissRelease(chapter.slug, member.id, latestRelease.version);
    setDismissedVersion(latestRelease.version);
    if (focusInside) {
      requestAnimationFrame(() => {
        const nextTarget = workingInputRef.current ?? openSessionRef.current;
        if (nextTarget?.isConnected) nextTarget.focus();
        else giveKeyboardTo(null);
      });
    }
  }

  return (
    <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-1 gap-8">
        <h1 {...heading} className="text-title sm:text-title-lg">
          {text.home.title}
        </h1>
        <p className="min-h-two-lines text-body break-words">
          {text.home.signedInAs(member.name, text.role[member.role], chapter.name)}
        </p>
      </div>
      {showWhatsNewSkeleton && whatsNewWaiting}
      {showWhatsNew && (
        <div
          ref={whatsNewRef}
          className="flex items-center justify-between gap-12 border-t border-line pt-16"
        >
          <Link
            to="/$chapter/whats-new"
            params={{ chapter: chapter.slug }}
            state={{ pressed: true }}
            className="inline-flex min-h-control-dense min-w-0 flex-1 items-center text-body-sm text-ink underline underline-offset-4 hover:no-underline active:text-ink-soft"
          >
            <span className="wrap-anywhere">{words.whatsNew(latestRelease.title)}</span>
          </Link>
          <button
            type="button"
            {...oncePerGesture(onDismiss)}
            className="inline-flex min-h-control-dense shrink-0 cursor-pointer items-center rounded-control px-12 text-body-sm text-ink-soft ease-brand hover:bg-line hover:text-ink active:bg-line active:text-ink motion-safe:transition motion-safe:duration-fast"
          >
            {words.dismiss}
          </button>
        </div>
      )}
      {loaded.state === 'refused' ? (
        <div className="border-t border-line pt-24">
          <NotLoaded says={words.failed} retry={loaded.retry} />
        </div>
      ) : (
        <VerifiedPanel
          key={member.id}
          data={snapshot}
          ticket={loaded.guard.ticket}
          fallback={
            <>
              {startSessionWaiting}
              <p className="sr-only">{text.load.waiting}</p>
            </>
          }
        >
          {(data) => (
            <HomeStartForm
              snapshot={data}
              loaded={loaded}
              workingInputRef={workingInputRef}
              openSessionRef={openSessionRef}
            />
          )}
        </VerifiedPanel>
      )}
    </Card>
  );
}
