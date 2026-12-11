import type { Me, OwnProfile } from '@nucleate/shared';
import { Link, Outlet, useLocation } from '@tanstack/react-router';
import { MessageSquare } from 'lucide-react';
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
import { ChapterLive, requiresAccessCheck, useAnswer } from '../api';
import { onRecipientDenial } from '../notifications/recipient-check';
import { ChapterRoute } from './chapter-route';
import { ShellProfile, useProfileVisit } from './profile-visit';
import { FirstSignInWaiting } from '../profile/first-sign-in-waiting';
import { WaitingForOnboarding } from '../onboarding-card';
import { feedWaitingShape } from '../feed/feed-card';
import { CouldNotLoadNotice, NothingHere } from '../home-screen';
import { BellLink, NotificationBell } from '../notifications/notifications-screen';
import { WaitingForNotifications } from '../notifications/notifications-card';
import { text } from '../text';
import { Card } from '../ui/card';
import { Page } from '../ui/page';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { keyboardIsOnPage } from '../ui/keyboard';
import { Logo } from '../ui/logo';
import { KeepChapter, KeepMe, MeInChapter, TitleTakesKeyboard } from './chapter';
import { PlaceCard } from './places';

const FirstSignIn = lazy(async () => ({
  default: (await import('../profile/profile-screens')).FirstSignIn,
}));

/**
 * While the chapter is asked who the member is, Home's four cards unseen: they take the room Home
 * will take, the screen most often opened, so that nothing moves when the answer comes.
 */
const waiting = (
  <>
    <div aria-hidden className="invisible grid grid-cols-1 gap-16">
      <PlaceCard place="home" onFirstStep={() => undefined}>
        <p className="min-h-two-lines text-body" />
      </PlaceCard>
      <WaitingForOnboarding />
      <WaitingForNotifications />
      {feedWaitingShape}
    </div>
    <p className="sr-only">{text.load.waiting}</p>
  </>
);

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
  const profile = useProfileVisit(chapter, restoreIdentity, refuse);
  const expected = useRef<{ member: string; first: boolean }>(undefined);
  const me = useAnswer(() => profile.load(expected.current?.member));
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
      revoke() {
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
    if (signedOut) location.replace('/');
  }, [signedOut]);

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
  const member = me.state === 'ready' ? { ...me.data.member, ...kept } : undefined;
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
  const chapterNow = me.state === 'ready' && { ...me.data.chapter, ...keptOfChapter };
  const ready = chapterNow && member ? { chapter: chapterNow, member } : undefined;
  const navigation = withheld ? undefined : ready;
  const mainClass = `grid w-full ${width} grid-cols-1 gap-16`;
  const shell = (
    <div data-accent={ready?.chapter.accent} className="contents">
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
          <header className="chapter-header relative flex w-full max-w-form flex-col items-center sm:h-control sm:flex-row sm:justify-end">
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
        )}
        <ChapterRoute
          // Only routes with a member-verified editor or route-specific recovery keep local state.
          // Other server views start a new resource read when the chapter reopens.
          retain={
            place === 'home' ||
            place === 'board' ||
            /^\/\$chapter\/(events\/|task\/|playbooks\/\$id$|notifications(?:\/|$)|profile$|invitations$|settings$|feedback$)/.test(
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
        {!alone && navigation && (
          <footer className={`flex w-full ${width} justify-center pt-8`}>
            <Link
              to="/$chapter/feedback"
              params={{ chapter }}
              search={route === '/$chapter/feedback' ? { from: undefined } : { from: pathname }}
              state={{ pressed: true }}
              className="inline-flex min-h-control-dense items-center gap-8 rounded-control px-16 text-body-sm text-ink-soft ease-brand hover:bg-line hover:text-ink motion-safe:transition motion-safe:duration-fast aria-[current]:text-ink"
            >
              <MessageSquare aria-hidden className="size-16 shrink-0" strokeWidth={1.5} />
              {text.shell.feedback}
            </Link>
          </footer>
        )}
      </div>
      {!alone && <Bar me={navigation} />}
      {!alone && navigation && <MoreSheet me={navigation} />}
    </div>
  );
  return <ChapterLive value={live}>{shell}</ChapterLive>;
}
