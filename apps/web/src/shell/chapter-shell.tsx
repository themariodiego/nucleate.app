import type { Me, OwnProfile } from '@nucleate/shared';
import { Link, Outlet, useLocation } from '@tanstack/react-router';
import { MessageSquare, Search } from 'lucide-react';
import { Bar, MoreSheet, Rail, useWhere } from './navigation';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { api, ChapterLive, memberChanged, refusalOf, requiresAccessCheck, useAnswer } from '../api';
import { onRecipientDenial } from '../notifications/recipient-check';
import { isDeletingAccount, sessionChannel } from '../session-change';
import { ChapterRoute } from './chapter-route';
import { ShellProfile, useProfileVisit } from './profile-visit';
import { FirstSignInWaiting } from '../profile/first-sign-in-waiting';
import { homeWaiting as waiting } from './home-waiting';
import { CouldNotLoadNotice, NothingHere } from '../home-screen';
import { BellLink, NotificationBell } from '../notifications/notifications-screen';
import { text } from '../text';
import { Card } from '../ui/card';
import { Page } from '../ui/page';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { keyboardIsOnPage } from '../ui/keyboard';
import { Logo } from '../ui/logo';
import { hasSavedDrafts, pwaState, UPDATE_EVENT } from '../pwa/boot';
import { clearLastPlace, rememberLastPlace } from '../pwa/last-place';
import {
  clearOfflineData,
  hasOfflineQueue,
  isDeviceOffline,
  offlineGeneration,
} from '../pwa/offline-shell';
import { KeepChapter, KeepMe, MeInChapter, TitleTakesKeyboard } from './chapter';

const FirstSignIn = lazy(async () => ({
  default: (await import('../profile/profile-screens')).FirstSignIn,
}));
const CommandPalette = lazy(() => import('./command-palette'));
const loadOfflineBoot = () => import('../pwa/offline-boot');
const OfflineStatus = lazy(() => import('../pwa/offline-status'));
const UpdateBanner = lazy(() => import('../pwa/update-banner'));

const bootOffline = <T,>(
  req: Promise<T>,
  save: (mod: Awaited<ReturnType<typeof loadOfflineBoot>>, value: T) => void,
  finish: (
    mod: Awaited<ReturnType<typeof loadOfflineBoot>>,
    req: Promise<T>,
    gen: number,
  ) => Promise<T>,
  clearOnAccessCheck = false,
) => {
  const gen = offlineGeneration();
  return req.then(
    (value) => {
      // Persist offline boot metadata once the active screen has painted so online boot on 4G
      // never competes with first paint for CPU or network slots.
      setTimeout(() => {
        if (offlineGeneration() !== gen) return;
        void loadOfflineBoot()
          .then((mod) => {
            if (offlineGeneration() === gen) save(mod, value);
          })
          .catch(() => undefined);
      }, 400);
      return value;
    },
    (error: unknown) =>
      loadOfflineBoot().then(
        (mod) => finish(mod, req, gen),
        () => {
          if (clearOnAccessCheck && requiresAccessCheck(error) && offlineGeneration() === gen) {
            clearOfflineData();
          }
          throw error;
        },
      ),
  );
};

export const loadSession = () =>
  bootOffline(
    api.session(),
    (mod, data) => {
      if (data.chapters.length > 0) mod.saveOfflineSession(data.chapters);
    },
    (mod, req, gen) => mod.finishOfflineSession(req, gen),
  );

const PREFETCH_ME_TTL_MS = 5_000;

interface PrefetchedMeEntry {
  chapter: string;
  gen: number;
  promise: Promise<Me>;
  data?: Me;
  settled: boolean;
  expiresAt: number;
  cleanup: () => void;
}

let activeChapter: string | undefined;
let prefetchedMe: PrefetchedMeEntry | undefined;

function clearPrefetchedMe(target?: PrefetchedMeEntry): void {
  if (!prefetchedMe) return;
  if (target && prefetchedMe !== target) return;
  const current = prefetchedMe;
  prefetchedMe = undefined;
  current.cleanup();
}

function isPrefetchedMeValid(entry: PrefetchedMeEntry, chapter: string): boolean {
  return (
    entry.chapter === chapter && entry.gen === offlineGeneration() && Date.now() < entry.expiresAt
  );
}

const readChapterMe = (chapter: string, expected?: string) =>
  bootOffline(
    api.me(chapter, expected),
    (mod, data) => {
      mod.saveOfflineMe(chapter, data);
    },
    (mod, req, gen) => mod.finishOfflineMe(chapter, expected, req, gen),
    true,
  );

/**
 * Starts the chapter membership check in `chapter.beforeLoad` when entering a chapter so `/me`
 * runs in parallel with the active route's lazy chunk instead of waiting for `ChapterShell` to
 * mount. One-shot, bounded by a short TTL, and invalidated on sign-out/switch, cross-tab session
 * broadcasts, `pagehide`, `visibilitychange` (`hidden`), or rejection.
 */
export function prefetchChapterMe(chapter: string): void {
  const gen = offlineGeneration();
  if (activeChapter === chapter) return;
  if (prefetchedMe && !prefetchedMe.settled && isPrefetchedMeValid(prefetchedMe, chapter)) return;
  clearPrefetchedMe();
  const promise = readChapterMe(chapter);
  let cleaned = false;
  const changes = sessionChannel();
  const win = typeof window !== 'undefined' ? window : undefined;
  const doc = typeof document !== 'undefined' ? document : undefined;
  let ttlTimer: ReturnType<typeof setTimeout> | undefined;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (ttlTimer !== undefined) {
      clearTimeout(ttlTimer);
      ttlTimer = undefined;
    }
    changes?.removeEventListener('message', onSessionChange);
    changes?.close();
    if (typeof win?.removeEventListener === 'function') {
      win.removeEventListener('pagehide', onPageHide);
    }
    if (typeof doc?.removeEventListener === 'function') {
      doc.removeEventListener('visibilitychange', onVisibilityChange);
    }
  };
  const entry: PrefetchedMeEntry = {
    chapter,
    gen,
    promise,
    settled: false,
    expiresAt: Date.now() + PREFETCH_ME_TTL_MS,
    cleanup,
  };
  const onSessionChange = () => {
    clearOfflineData();
    clearPrefetchedMe(entry);
  };
  const onPageHide = () => {
    clearPrefetchedMe(entry);
  };
  const onVisibilityChange = () => {
    if (doc?.hidden) clearPrefetchedMe(entry);
  };
  changes?.addEventListener('message', onSessionChange);
  if (typeof win?.addEventListener === 'function') win.addEventListener('pagehide', onPageHide);
  if (typeof doc?.addEventListener === 'function') {
    doc.addEventListener('visibilitychange', onVisibilityChange);
  }
  ttlTimer = setTimeout(() => {
    clearPrefetchedMe(entry);
  }, PREFETCH_ME_TTL_MS);

  prefetchedMe = entry;
  void promise.then(
    (data) => {
      entry.settled = true;
      if (prefetchedMe === entry) {
        if (offlineGeneration() === gen && Date.now() < entry.expiresAt) {
          entry.data = data;
        } else {
          clearPrefetchedMe(entry);
        }
      }
    },
    () => {
      entry.settled = true;
      clearPrefetchedMe(entry);
    },
  );
}

/**
 * Waits briefly (up to `maxWaitMs`) for an in-flight `prefetchChapterMe` so the shell can commit
 * directly to the ready screen when `/me` arrives right alongside the route chunk, avoiding a
 * redundant skeleton render and paint cycle while still showing the skeleton if `/me` is slow.
 */
export async function waitForPrefetchedChapterMe(
  chapter: string,
  maxWaitMs: number,
): Promise<void> {
  if (
    prefetchedMe &&
    (prefetchedMe.gen !== offlineGeneration() || Date.now() >= prefetchedMe.expiresAt)
  ) {
    clearPrefetchedMe(prefetchedMe);
    return;
  }
  const pending =
    prefetchedMe?.chapter === chapter && !prefetchedMe.settled ? prefetchedMe.promise : undefined;
  if (!pending) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    pending.then(
      () => undefined,
      () => undefined,
    ),
    new Promise<void>((resolve) => {
      timer = setTimeout(resolve, maxWaitMs);
    }),
  ]);
  if (timer !== undefined) clearTimeout(timer);
}

export function takePrefetchedChapterMe(chapter: string): Me | undefined {
  if (prefetchedMe?.chapter !== chapter) return undefined;
  if (!isPrefetchedMeValid(prefetchedMe, chapter)) {
    clearPrefetchedMe(prefetchedMe);
    return undefined;
  }
  if (prefetchedMe.data !== undefined) {
    const data = prefetchedMe.data;
    clearPrefetchedMe(prefetchedMe);
    return data;
  }
  return undefined;
}

export const loadChapterMe = (chapter: string, expected?: string) => {
  if (expected === undefined && prefetchedMe?.chapter === chapter) {
    if (isPrefetchedMeValid(prefetchedMe, chapter)) {
      const hit = prefetchedMe.promise;
      clearPrefetchedMe(prefetchedMe);
      return hit;
    }
    clearPrefetchedMe(prefetchedMe);
  }
  return readChapterMe(chapter, expected);
};

/** Clears any held chapter `/me` prefetch and detaches its listeners (for unit tests). */
export function resetPrefetchedChapterMeForTest(): void {
  clearPrefetchedMe();
  activeChapter = undefined;
}

function focusRecovery(card: HTMLDivElement | null) {
  if (keyboardIsOnPage()) card?.querySelector<HTMLElement>('[data-member-focus]')?.focus();
}

/**
 * Every screen of one chapter stands in this shell: the rail on a computer, the bar on a phone, and
 * the sheet behind More around the screen of the address. It asks the chapter once who the person
 * is there, the one membership check, and draws the rail and the bar while it waits, with nothing
 * of the chapter in them, but the places every chapter has: so nothing moves for a member when the
 * answer comes. Everything a screen inside it shows comes from that one chapter's store.
 *
 * Nobody signed in is taken to the way in, and somebody who is not a member there is told so,
 * with nothing of the chapter around it: they see the rail or the bar come and go. A member who has not said their name in this chapter is
 * asked it first, whichever of its addresses they open, with nothing around the step that leads
 * past it. Once it is saved, the screen they came for, with the keyboard on its title.
 *
 * One screen stands in it alone: the session a member is in (story 7.1), which is a single card in
 * the middle of an empty window, with no rail, no bar, no logotype and no bell around it
 * (docs/DESIGN.md, section 5). The membership check and everything it guards are the same.
 *
 * The shell names the chapter's accent on the element around everything it draws, which is what
 * makes the accent tokens that colour's on every screen of the chapter (`styles.css`). The element
 * has no box of its own: the rail, the screen and the bar are laid out as if it were not there.
 */
export function ChapterShell({ chapter }: { chapter: string }) {
  const [kept, setKept] = useState<Partial<OwnProfile>>({});
  const [keptOfChapter, setKeptOfChapter] = useState<Partial<Me['chapter']>>({});
  const [withheld, setWithheld] = useState<{ error: unknown }>();
  const refuse = useCallback((error: unknown) => {
    setWithheld({ error });
  }, []);
  const restoreIdentity = useCallback((confirmed: Me) => {
    setKept(confirmed.member);
    setKeptOfChapter(confirmed.chapter);
    setWithheld(undefined);
  }, []);
  const [initialMe] = useState(() => takePrefetchedChapterMe(chapter));
  const profile = useProfileVisit(chapter, restoreIdentity, refuse, loadChapterMe, initialMe);
  useLayoutEffect(() => {
    activeChapter = chapter;
    return () => {
      if (activeChapter === chapter) activeChapter = undefined;
    };
  }, [chapter]);
  const expected = useRef<{ member: string; first: boolean }>(undefined);
  const me = useAnswer(() => profile.load(expected.current?.member), initialMe);
  const memberId = me.state === 'ready' ? me.data.member.id : undefined;
  const bellFocused = useRef(false);
  const trackBell = useCallback((node: HTMLAnchorElement | null) => {
    if (!node) return;
    if (bellFocused.current && keyboardIsOnPage()) node.focus();
    return () => {
      bellFocused.current = document.activeElement === node;
    };
  }, []);
  const retry = me.retry;
  const pathname = useLocation({ select: (location) => location.pathname });
  const pressed = useLocation({ select: ({ state }) => state.pressed ?? false });
  const { route, place } = useWhere();
  const alone = route === '/$chapter/session';
  // Every screen stands in a form's column, but the board, which has four columns to hold, and a
  // task or playbook, which uses the reading column, as a member's week does, whose two weeks
  // stand side by side there, and their XP history (story 8.1). The form a task is written in
  // keeps a form's width inside it, since the two share that address.
  const width =
    route === '/$chapter/$place' && place === 'board'
      ? 'max-w-board'
      : route === '/$chapter/task/$id' ||
          route === '/$chapter/week' ||
          route === '/$chapter/xp' ||
          route === '/$chapter/growth/one-on-ones/$id' ||
          route === '/$chapter/health' ||
          route === '/$chapter/partners' ||
          route === '/$chapter/partners/$id' ||
          route === '/$chapter/search' ||
          route === '/$chapter/whats-new' ||
          place === 'playbooks'
        ? 'max-w-reading'
        : 'max-w-form';
  // What the member saved since the chapter answered, and where the name step was saved.
  const [namedAt, setNamedAt] = useState<string>();
  const live = useMemo(() => {
    if (!memberId) return;
    let retired = false;
    const restricted = new Set<() => void>();
    return {
      member: memberId,
      restricted,
      retryRefused: new Set<() => void>(),
      revoke: () => {
        if (retired) return;
        retired = true;
        expected.current = {
          member: memberId,
          first: !document.querySelector('[data-chapter-bell]'),
        };
        profile.forget();
        // Invalidate each in-flight restricted read before retiring the whole shell.
        for (const check of restricted) check();
        setKept({});
        setKeptOfChapter({});
        retry();
      },
    };
  }, [memberId, profile, retry]);
  useLayoutEffect(() => {
    if (!live) return;
    return onRecipientDenial(chapter, live.member, (error) => {
      // Keep the current route and its keyboard recovery while withdrawing the shell identity.
      refuse(error);
      if (profile.deny(live.member)) for (const check of live.restricted) check();
    });
  }, [chapter, live, profile, refuse]);
  const keep = useCallback(
    (saved: Partial<OwnProfile>) => {
      profile.keep(saved);
      setKept((before) => ({ ...before, ...saved }));
    },
    [profile],
  );
  const keepChapter = useCallback(
    (saved: Partial<Me['chapter']>) => {
      profile.keepChapter(saved);
      setKeptOfChapter((before) => ({ ...before, ...saved }));
    },
    [profile],
  );
  const signedOut = me.state === 'refused' && me.refusal === 'signed-out';
  useEffect(() => {
    if (signedOut && !isDeletingAccount()) {
      clearLastPlace();
      location.replace('/');
    }
  }, [signedOut]);

  const member = me.state === 'ready' ? { ...me.data.member, ...kept } : undefined;
  const chapterNow = me.state === 'ready' ? { ...me.data.chapter, ...keptOfChapter } : undefined;
  const ready = chapterNow && member ? { chapter: chapterNow, member } : undefined;
  const navigation = withheld || !member?.name ? undefined : ready;
  const navChapter = navigation?.chapter.slug;
  const navMember = navigation?.member.id;
  const accessLost =
    Boolean(withheld) ||
    (me.state === 'refused' &&
      (me.refusal === 'not-found' ||
        me.refusal === 'not-allowed' ||
        requiresAccessCheck(me.error)));
  const [updateReady, setUpdateReady] = useState(() => pwaState.updateReady);
  const [offlineStatusReady, setOfflineStatusReady] = useState(
    () => isDeviceOffline() || hasOfflineQueue(),
  );
  useEffect(() => {
    if (offlineStatusReady || !navChapter || !navMember) return;
    const enable = () => {
      setOfflineStatusReady(true);
    };
    if (isDeviceOffline() || hasOfflineQueue()) {
      enable();
      return;
    }
    window.addEventListener('offline', enable, { once: true });
    const timer = window.setTimeout(enable, 400);
    return () => {
      window.removeEventListener('offline', enable);
      window.clearTimeout(timer);
    };
  }, [offlineStatusReady, navChapter, navMember]);
  useEffect(() => {
    const sync = () => {
      setUpdateReady(pwaState.updateReady);
    };
    window.addEventListener(UPDATE_EVENT, sync);
    sync();
    return () => {
      window.removeEventListener(UPDATE_EVENT, sync);
    };
  }, []);
  const isWithheld = withheld !== undefined;
  const keepMemberDraftsOnWithheld =
    isWithheld &&
    (refusalOf(withheld.error) === 'signed-out' ||
      refusalOf(withheld.error) === 'failed' ||
      memberChanged(withheld.error));
  useEffect(() => {
    if (accessLost) {
      if (keepMemberDraftsOnWithheld) clearLastPlace({ keepMemberDrafts: true });
      else if (isWithheld) clearLastPlace({ keepSessionProposal: true });
      else clearLastPlace();
    } else if (navChapter && navMember) {
      rememberLastPlace(navChapter, navMember, pathname);
      if (hasSavedDrafts()) {
        let stop: (() => void) | undefined;
        let cancelled = false;
        void import('../pwa/draft-preserve').then(({ restoreDraftsFor }) => {
          if (!cancelled) stop = restoreDraftsFor(navChapter, navMember, pathname);
        });
        return () => {
          cancelled = true;
          stop?.();
        };
      }
    }
  }, [accessLost, isWithheld, keepMemberDraftsOnWithheld, navChapter, navMember, pathname]);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const paletteReturnFocus = useRef<HTMLElement | null>(null);
  const paletteRestoreFocus = useRef(false);
  const paletteAllowed =
    me.state === 'ready' && Boolean(me.data.member.name || kept.name) && !withheld;
  const closePalette = useCallback(() => {
    setPaletteOpen(false);
  }, []);
  const closePaletteSilently = useCallback(() => {
    paletteRestoreFocus.current = false;
    paletteReturnFocus.current = null;
    setPaletteOpen(false);
  }, []);
  useEffect(() => {
    closePaletteSilently();
  }, [chapter, memberId, closePaletteSilently]);
  useEffect(() => {
    if (!paletteOpen) return;
    const onVisibility = () => {
      if (document.hidden) closePaletteSilently();
    };
    const changes = sessionChannel();
    changes?.addEventListener('message', closePaletteSilently);
    window.addEventListener('blur', closePaletteSilently);
    window.addEventListener('pagehide', closePaletteSilently);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      changes?.close();
      window.removeEventListener('blur', closePaletteSilently);
      window.removeEventListener('pagehide', closePaletteSilently);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [paletteOpen, closePaletteSilently]);
  useEffect(() => {
    if (!paletteAllowed) {
      closePaletteSilently();
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.isComposing ||
        !(event.metaKey || event.ctrlKey) ||
        event.altKey ||
        event.shiftKey ||
        event.key.toLowerCase() !== 'k'
      ) {
        return;
      }
      if (paletteOpen) {
        event.preventDefault();
        paletteRestoreFocus.current = true;
        setPaletteOpen(false);
        return;
      }
      if (document.querySelector('dialog[open], [aria-modal="true"]')) return;
      event.preventDefault();
      paletteRestoreFocus.current = false;
      paletteReturnFocus.current =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setPaletteOpen(true);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [paletteAllowed, paletteOpen, closePaletteSilently]);

  const recovering = expected.current && me.state === 'refused' && !signedOut;
  const recovery = recovering ? (
    <Card className="grid grid-cols-1 gap-16" ref={focusRecovery}>
      {requiresAccessCheck(me.error) ? (
        <MemberChanged error={me.error} heading />
      ) : (
        <>
          <h1 className="text-title sm:text-title-lg">{text.load.failed}</h1>
          <NotLoaded says={text.load.checkConnection} retry={retry} announce />
        </>
      )}
    </Card>
  ) : undefined;
  if (expected.current?.first && me.state !== 'ready')
    return recovery ? <Page>{recovery}</Page> : <FirstSignInWaiting />;
  if (!recovering && me.state === 'refused' && me.refusal !== 'failed' && !signedOut) {
    // One card for every way of not being there, as a member's page has its own (story 2.4).
    return route === '/$chapter/people/$id' ? (
      <NothingHere title={text.person.nobody} says={text.person.checkAddress} />
    ) : (
      <NothingHere />
    );
  }
  if (me.state === 'ready' && !member?.name) {
    const onSaved = (profile: OwnProfile) => {
      keep(profile);
      setNamedAt(pathname);
    };
    return (
      <ChapterLive value={live}>
        <KeepMe value={keep}>
          <Suspense fallback={<FirstSignInWaiting {...me.data} />}>
            <ShellProfile value={profile}>
              <FirstSignIn me={me.data} onSaved={onSaved} />
            </ShellProfile>
          </Suspense>
        </KeepMe>
      </ChapterLive>
    );
  }
  const offlineSlot = isDeviceOffline() ? (
    <div aria-hidden className={`invisible flex w-full ${width} gap-12 border px-16 py-12`}>
      <span className="size-16 shrink-0" />
      <div className="grid flex-1 gap-4">
        <p className="text-body">{text.load.waiting}</p>
        <p className="text-body-sm">{text.events.empty}</p>
      </div>
    </div>
  ) : null;
  const mainClass = `grid w-full ${width} grid-cols-1 gap-16`;
  const shell = (
    <div
      data-accent={ready?.chapter.accent}
      className="contents"
      onKeyDown={(event) => {
        if (
          alone ||
          event.defaultPrevented ||
          event.key !== 'Tab' ||
          event.shiftKey ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey
        ) {
          return;
        }
        const active = document.activeElement;
        const main = document.getElementById('main-content');
        if (
          !(active instanceof HTMLElement) ||
          !main ||
          !main.contains(active) ||
          active.closest('dialog[open]')
        ) {
          return;
        }
        // On phones the bottom bar sits after <main>, so native Tab reaches it directly.
        const bar = document.querySelector<HTMLElement>('nav[data-bar]');
        if (bar && bar.getClientRects().length > 0) return;
        const stops = [
          ...main.querySelectorAll<HTMLElement>(
            'a[href], button:enabled, input:enabled, select:enabled, textarea:enabled, summary, [tabindex]:not([tabindex="-1"])',
          ),
        ].filter((stop) => !stop.closest('[inert]') && stop.getClientRects().length > 0);
        const hasLaterStop =
          active === main
            ? stops.length > 0
            : stops.some((stop) =>
                Boolean(active.compareDocumentPosition(stop) & Node.DOCUMENT_POSITION_FOLLOWING),
              );
        if (hasLaterStop) return;
        const firstRailStop = document.querySelector<HTMLElement>('aside a[href]');
        if (!firstRailStop || firstRailStop.getClientRects().length === 0) return;
        event.preventDefault();
        firstRailStop.focus();
      }}
    >
      {!alone && (
        <a
          href="#main-content"
          onClick={(event) => {
            const main = document.getElementById('main-content');
            if (!main) return;
            event.preventDefault();
            main.focus();
            main.scrollIntoView({ block: 'start' });
          }}
          className="sr-only focus:not-sr-only focus:fixed focus:top-16 focus:left-16 focus:z-20 focus:inline-flex focus:min-h-control-dense focus:items-center focus:rounded-control focus:border focus:border-line-strong focus:bg-surface focus:px-16 focus:text-body-sm focus:text-ink focus:shadow-card"
        >
          {text.shell.skipToMain}
        </a>
      )}
      {!alone && <Rail me={navigation} />}
      <div
        className={
          alone
            ? 'flex min-h-dvh flex-col items-center justify-center p-16'
            : 'flex min-h-dvh flex-col items-center gap-16 px-16 pb-toast sm:ml-96 sm:pt-32'
        }
      >
        {/* On a phone the logotype heads every screen; on a computer the rail carries the symbol. */}
        {!alone && (
          <div className="relative isolate w-full max-w-form">
            {/* Kept in its own nav landmark beside <header> so role="banner" stays single-link (NotificationBell) and homePlacement stays fixed. */}
            {navigation && (
              <nav
                aria-label={text.shell.tools}
                className="absolute bottom-0 left-0 z-10 flex items-center gap-4 sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2"
              >
                <Link
                  to="/$chapter/search"
                  params={{ chapter }}
                  state={{ pressed: true }}
                  className="inline-flex min-h-control-dense items-center gap-8 rounded-control px-12 text-body-sm text-ink-soft ease-brand hover:bg-line hover:text-ink motion-safe:transition motion-safe:duration-fast aria-[current]:text-ink aria-[current]:underline aria-[current]:underline-offset-4"
                >
                  <Search aria-hidden className="size-16 shrink-0" strokeWidth={1.5} />
                  {text.shell.search}
                </Link>
                <Link
                  to="/$chapter/feedback"
                  params={{ chapter }}
                  search={route === '/$chapter/feedback' ? { from: undefined } : { from: pathname }}
                  state={{ pressed: true }}
                  className="inline-flex min-h-control-dense items-center gap-8 rounded-control px-12 text-body-sm text-ink-soft ease-brand hover:bg-line hover:text-ink motion-safe:transition motion-safe:duration-fast aria-[current]:text-ink aria-[current]:underline aria-[current]:underline-offset-4"
                >
                  <MessageSquare aria-hidden className="size-16 shrink-0" strokeWidth={1.5} />
                  {text.shell.feedback}
                </Link>
              </nav>
            )}
            <header className="relative flex w-full flex-col items-center sm:h-control sm:flex-row sm:justify-end">
              <div className="sm:hidden">
                <Logo />
              </div>
              {ready ? (
                <NotificationBell
                  key={ready.member.id}
                  chapter={chapter}
                  member={ready.member.id}
                  bellRef={trackBell}
                />
              ) : expected.current ? (
                <BellLink chapter={chapter} bellRef={trackBell} />
              ) : (
                <span aria-hidden className="h-control-dense sm:hidden" />
              )}
            </header>
          </div>
        )}
        {!alone &&
          (offlineStatusReady && navChapter && navMember && live ? (
            <Suspense fallback={offlineSlot}>
              <OfflineStatus
                key={`${navChapter}:${navMember}`}
                chapter={navChapter}
                memberId={navMember}
                widthClass={width}
                onAccessLost={live.revoke}
              />
            </Suspense>
          ) : (
            offlineSlot
          ))}
        {!alone && updateReady && navigation && (
          <MeInChapter value={navigation}>
            <Suspense fallback={null}>
              <UpdateBanner
                pathname={pathname}
                width={width}
                waitingWorker={pwaState.waitingWorker}
                onDismiss={() => {
                  pwaState.updateReady = false;
                  setUpdateReady(false);
                }}
              />
            </Suspense>
          </MeInChapter>
        )}
        <ChapterRoute
          // Only routes with a member-verified editor or route-specific recovery keep local state.
          // Other server views start a new resource read when the chapter reopens.
          retain={
            place === 'home' ||
            place === 'board' ||
            /^\/\$chapter\/(events\/|task\/|playbooks\/\$id$|notifications(?:\/|$)|profile$|invitations$|settings$|feedback$|search$|whats-new$)/.test(
              route ?? '',
            )
          }
          className={mainClass}
          busy={me.state === 'loading' || signedOut}
          denial={ready ? withheld : undefined}
          retry={() => {
            profile.recover();
            for (const check of live?.retryRefused ?? []) check();
          }}
        >
          {ready ? (
            <MeInChapter value={ready}>
              <KeepMe value={keep}>
                <KeepChapter value={keepChapter}>
                  <TitleTakesKeyboard value={namedAt === pathname || pressed}>
                    <ShellProfile value={profile}>
                      <Outlet />
                    </ShellProfile>
                  </TitleTakesKeyboard>
                </KeepChapter>
              </KeepMe>
            </MeInChapter>
          ) : me.state === 'refused' && !signedOut ? (
            (recovery ?? (
              <Card>
                <CouldNotLoadNotice retry={me.retry} />
              </Card>
            ))
          ) : alone ? (
            <p className="sr-only">{text.load.waiting}</p>
          ) : (
            waiting
          )}
        </ChapterRoute>
      </div>
      {!alone && <Bar me={navigation} />}
      {!alone && navigation && <MoreSheet me={navigation} />}
      {navigation && paletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            key={navigation.member.id}
            chapter={chapter}
            me={navigation}
            pathname={pathname}
            route={route}
            returnFocus={paletteReturnFocus}
            shouldRestoreFocus={paletteRestoreFocus}
            onClose={closePalette}
          />
        </Suspense>
      )}
    </div>
  );
  return <ChapterLive value={live}>{shell}</ChapterLive>;
}
