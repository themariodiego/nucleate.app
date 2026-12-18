import type { HomeSnapshot } from '@nucleate/shared/home';
import { Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { dismissRelease, readDismissedRelease } from '../pwa/last-place';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { startSessionWaiting, whatsNewWaiting } from '../shell/home-waiting';
import { homeWords, text } from '../text';
import { Card } from '../ui/card';
import { giveKeyboardTo, oncePerGesture, restOfGestureGoesNowhere } from '../ui/keyboard';
import { NotLoaded } from '../ui/not-loaded';
import { VerifiedPanel } from '../ui/verified-panel';
import type { useMemberRows } from '../use-member-rows';
import { HomeStartForm } from './home-start-form';

const words = homeWords;

type LoadedHome = ReturnType<typeof useMemberRows<HomeSnapshot>>;

/**
 * Home's top card (Card 0): title, identity line, one calm dismissible What's new line (AC4),
 * and the Start session prompt with held tasks (AC1). Reports a failed Home summary read once
 * here so Cards 1 and 2 never duplicate error alerts.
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
  const reserveWhatsNew = dismissedVersion === null;

  function onDismiss(version: string) {
    restOfGestureGoesNowhere();
    const active = document.activeElement;
    const focusInside = Boolean(active && whatsNewRef.current?.contains(active));
    dismissRelease(chapter.slug, member.id, version);
    setDismissedVersion(version);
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
              {reserveWhatsNew && whatsNewWaiting}
              {startSessionWaiting}
              <p className="sr-only">{text.load.waiting}</p>
            </>
          }
        >
          {(data) => {
            const release = data.latestRelease;
            const showWhatsNew = release !== null && dismissedVersion !== release.version;
            return (
              <>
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
                      <span className="wrap-anywhere">{words.whatsNew(release.title)}</span>
                    </Link>
                    <button
                      type="button"
                      {...oncePerGesture(() => {
                        onDismiss(release.version);
                      })}
                      className="inline-flex min-h-control-dense shrink-0 cursor-pointer items-center rounded-control border border-transparent px-12 text-body-sm text-ink-soft ease-brand hover:bg-line hover:text-ink active:border-ink active:bg-line active:text-ink motion-safe:transition motion-safe:duration-fast motion-safe:enabled:active:scale-pressed"
                    >
                      {words.dismiss}
                    </button>
                  </div>
                )}
                <HomeStartForm
                  snapshot={data}
                  loaded={loaded}
                  workingInputRef={workingInputRef}
                  openSessionRef={openSessionRef}
                />
              </>
            );
          }}
        </VerifiedPanel>
      )}
    </Card>
  );
}
