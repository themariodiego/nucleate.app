import { TeamsWaiting } from './teams/teams-waiting';
import {
  createRootRoute,
  createRoute,
  createRouter,
  getRouteApi,
  redirect,
  RouterProvider,
  useNavigate,
  useLocation,
} from '@tanstack/react-router';
import { signInLinkSchema, type NotificationTarget } from '@nucleate/shared';
import {
  lazy,
  Suspense,
  useContext,
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import { useAnswer } from './api';
import { requestKept } from './connector/pending';
import { isStandalone } from './pwa/boot';
import {
  clearLastPlace,
  clearPendingProposalDrafts,
  hasPendingProposalReturn,
  readLastPlaceFor,
  shouldResumeLastPlace,
  verifyLastPlace,
} from './pwa/last-place';
import { listenForSessionWipe } from './session-change';
import { CouldNotLoad, CouldNotLoadNotice, invitedTo, Notice, SignOut } from './home-screen';
import { SignInScreen } from './sign-in-screen';
import { OpenNotification, NotificationDestination } from './notifications/notifications-screen';
import { CrewOpening } from './events/crew-waiting';
import { ProposalWaiting } from './events/proposal-waiting';
import { ReadingLayout, useReadingLayout } from './ui/reading-card';
import { Card } from './ui/card';
import {
  ChapterShell,
  loadChapterMe,
  loadSession,
  prefetchChapterMe,
  waitForPrefetchedChapterMe,
} from './shell/chapter-shell';
import { homeWaiting } from './shell/home-waiting';
import { isPlace } from './shell/navigation';
import { NoPageHere } from './shell/places';
import { text } from './text';
import { BoardOpening } from './tasks/board-waiting';
import { Centred } from './ui/centred';
import { KeepPlaybookFocus, PlaybookLoading } from './playbooks/playbook-loading';
import { TitleTakesKeyboard, useMe } from './shell/chapter';

const loadCrewScreen = () => import('./events/crew-screen');
const CrewScreen = lazy(loadCrewScreen);
let boardLoaded: typeof import('./tasks/board-screen').BoardScreen | undefined;
let boardPromise: Promise<typeof import('./tasks/board-screen')> | undefined;
const loadBoardScreen = () =>
  (boardPromise ??= import('./tasks/board-screen').then(
    (mod) => {
      boardLoaded = mod.BoardScreen;
      return mod;
    },
    (error: unknown) => {
      boardPromise = undefined;
      throw error;
    },
  ));
let taskLoaded: typeof import('./tasks/task-screen').TaskScreen | undefined;
let taskPromise: Promise<{ default: typeof import('./tasks/task-screen').TaskScreen }> | undefined;
const loadTaskScreen = () =>
  (taskPromise ??= import('./tasks/task-screen').then(
    (mod) => {
      taskLoaded = mod.TaskScreen;
      return { default: mod.TaskScreen };
    },
    (error: unknown) => {
      taskPromise = undefined;
      throw error;
    },
  ));
let homeLoaded: typeof import('./home-page').HomeScreen | undefined;
let homePromise: Promise<{ default: typeof import('./home-page').HomeScreen }> | undefined;
const loadHomeScreen = () =>
  (homePromise ??= import('./home-page').then(
    (mod) => {
      homeLoaded = mod.HomeScreen;
      return { default: mod.HomeScreen };
    },
    (error: unknown) => {
      homePromise = undefined;
      throw error;
    },
  ));
// A full-document retry starts a fresh module map even in browsers that cache import failures.
const LazyBoardScreen = lazy(() =>
  loadBoardScreen().then(
    ({ BoardScreen }) => ({ default: BoardScreen }),
    () => ({ default: () => <BoardOpening failed /> }),
  ),
);
function BoardScreen() {
  const [Loaded] = useState(() => boardLoaded);
  return Loaded ? <Loaded /> : <LazyBoardScreen />;
}
const TeamsScreen = lazy(() =>
  import('./teams/teams-screen').then(
    ({ TeamsScreen }) => ({ default: TeamsScreen }),
    () => ({ default: ChapterDownloadFailed }),
  ),
);
const TeamScreen = lazy(() =>
  import('./teams/team-screen').then(
    ({ TeamScreen }) => ({ default: TeamScreen }),
    () => ({ default: ChapterDownloadFailed }),
  ),
);
const LazyTaskDetail = lazy(loadTaskScreen);
function TaskScreen(props: ComponentProps<typeof LazyTaskDetail>) {
  const [Loaded] = useState(() => taskLoaded);
  if (Loaded) return <Loaded {...props} />;
  return (
    <Suspense fallback={<LoadingCard />}>
      <LazyTaskDetail {...props} />
    </Suspense>
  );
}
const SettingsScreen = lazy(async () => ({
  default: (await import('./settings/settings-screen')).SettingsScreen,
}));
const ImportScreen = lazy(async () => ({
  default: (await import('./imports/import-screen')).ImportScreen,
}));
const HealthScreen = lazy(async () => ({
  default: (await import('./health/health-screen')).HealthScreen,
}));
const PlanningPage = lazy(() => import('./events/planning-page'));
// The Focus place and the session screen come with their words when one of them is opened.
let focusLoaded: typeof import('./focus/focus-screen').FocusScreen | undefined;
let focusPromise:
  Promise<{ default: typeof import('./focus/focus-screen').FocusScreen }> | undefined;
const loadFocusScreen = () =>
  (focusPromise ??= import('./focus/focus-screen').then(
    (mod) => {
      focusLoaded = mod.FocusScreen;
      return { default: mod.FocusScreen };
    },
    (error: unknown) => {
      focusPromise = undefined;
      throw error;
    },
  ));
const LazyFocusScreen = lazy(loadFocusScreen);
function FocusScreen() {
  const [Loaded] = useState(() => focusLoaded);
  return Loaded ? <Loaded /> : <LazyFocusScreen />;
}
let sessionLoaded: typeof import('./focus/session-screen').SessionScreen | undefined;
let sessionPromise:
  Promise<{ default: typeof import('./focus/session-screen').SessionScreen }> | undefined;
const loadSessionScreen = () =>
  (sessionPromise ??= import('./focus/session-screen').then(
    (mod) => {
      sessionLoaded = mod.SessionScreen;
      return { default: mod.SessionScreen };
    },
    (error: unknown) => {
      sessionPromise = undefined;
      throw error;
    },
  ));
const LazySessionScreen = lazy(loadSessionScreen);
function SessionScreen() {
  const [Loaded] = useState(() => sessionLoaded);
  return Loaded ? <Loaded /> : <LazySessionScreen />;
}
const WeekScreen = lazy(async () => ({
  default: (await import('./focus/week-screen')).WeekScreen,
}));
// A member's XP history and a lead's correction (story 8.1) come with their words when opened.
let rankLoaded: typeof import('./rank/rank-screen').RankScreen | undefined;
let rankPromise: Promise<{ default: typeof import('./rank/rank-screen').RankScreen }> | undefined;
const loadRankScreen = () =>
  (rankPromise ??= import('./rank/rank-screen').then(
    (mod) => {
      rankLoaded = mod.RankScreen;
      return { default: mod.RankScreen };
    },
    (error: unknown) => {
      rankPromise = undefined;
      throw error;
    },
  ));
const LazyRankScreen = lazy(loadRankScreen);
function RankScreen(props: ComponentProps<typeof LazyRankScreen>) {
  const [Loaded] = useState(() => rankLoaded);
  return Loaded ? <Loaded {...props} /> : <LazyRankScreen {...props} />;
}
const SeasonScreen = lazy(async () => ({
  default: (await import('./rank/season-form')).SeasonScreen,
}));
const PerksScreen = lazy(async () => ({
  default: (await import('./perks/perks-screen')).PerksScreen,
}));
const PerkScreen = lazy(async () => ({
  default: (await import('./perks/perk-form')).PerkScreen,
}));
const XpHistoryScreen = lazy(async () => ({
  default: (await import('./xp/history-screen')).XpHistoryScreen,
}));
const XpCorrectionScreen = lazy(async () => ({
  default: (await import('./xp/correction-screen')).XpCorrectionScreen,
}));
// Connector consent and Connect Claude settings load lazily so the shell bundle stays small.
const ConsentScreen = lazy(async () => ({
  default: (await import('./connector/consent-screen')).ConsentScreen,
}));
const ConnectClaudeScreen = lazy(async () => ({
  default: (await import('./connector/connect-claude-screen')).ConnectClaudeScreen,
}));
// Growth, contribution records (story 9.1), season goals (story 9.2), 1:1s (story 9.3), and opportunities (story 9.4) load with their words when opened.
const GrowthScreen = lazy(async () => ({
  default: (await import('./growth/growth-screen')).GrowthScreen,
}));
const SharedRecordScreen = lazy(async () => ({
  default: (await import('./growth/shared-record-screen')).SharedRecordScreen,
}));
const GoalsScreen = lazy(async () => ({
  default: (await import('./growth/goals-screen')).GoalsScreen,
}));
const OneOnOnesScreen = lazy(async () => ({
  default: (await import('./growth/one-on-ones-screen')).OneOnOnesScreen,
}));
const OneOnOneDetailScreen = lazy(async () => ({
  default: (await import('./growth/one-on-one-detail-screen')).OneOnOneDetailScreen,
}));
const OpportunitiesScreen = lazy(async () => ({
  default: (await import('./growth/opportunities-screen')).OpportunitiesScreen,
}));
const FeedbackScreen = lazy(async () => ({
  default: (await import('./feedback/feedback-screen')).FeedbackScreen,
}));
// Partners pipeline (story 10.4) loads with its words when opened.
const PartnersScreen = lazy(async () => ({
  default: (await import('./partners/partners-screen')).PartnersScreen,
}));
const PartnerDetailScreen = lazy(async () => ({
  default: (await import('./partners/partner-detail-screen')).PartnerDetailScreen,
}));
const LazyHomeScreen = lazy(loadHomeScreen);
function HomeScreen() {
  const [Loaded] = useState(() => homeLoaded);
  return Loaded ? <Loaded /> : <LazyHomeScreen />;
}
const EventsScreen = lazy(async () => ({
  default: (await import('./events/events-screen')).EventsScreen,
}));
const EventScreen = lazy(async () => ({
  default: (await import('./events/events-screen')).EventScreen,
}));
const PublicationScreen = lazy(async () => ({
  default: (await import('./feed/publication-screen')).PublicationScreen,
}));
const WhatsNewScreen = lazy(async () => ({
  default: (await import('./whats-new/whats-new-screen')).WhatsNewScreen,
}));
const loadSearchScreen = () =>
  import('./search/search-screen').then((mod) => ({ default: mod.SearchScreen }));
const SearchScreen = lazy(loadSearchScreen);
function LoadingCard() {
  return (
    <Card aria-busy="true">
      <p role="status">{text.load.waiting}</p>
    </Card>
  );
}

const ProposalPage = lazy(() => import('./events/proposal-page'));
function ProposalScreen(props: ComponentProps<typeof ProposalPage>) {
  return (
    <Suspense fallback={<ProposalWaiting mode={props.mode} />}>
      <ProposalPage {...props} />
    </Suspense>
  );
}

const Playbooks = lazy(async () => ({
  default: (await import('./playbooks/playbook-screens')).PlaybookScreen,
}));
function PlaybookScreen(props: ComponentProps<typeof Playbooks>) {
  const requested = useContext(TitleTakesKeyboard);
  const [claimed, keepFocus] = useState(false);
  return (
    <KeepPlaybookFocus value={keepFocus}>
      <TitleTakesKeyboard value={claimed ? 'ifUnclaimed' : requested}>
        <Suspense fallback={<PlaybookLoading mode={props.mode} />}>
          <Playbooks {...props} />
        </Suspense>
      </TitleTakesKeyboard>
    </KeepPlaybookFocus>
  );
}

/**
 * The way in. A signed-in person goes on to their chapter's home, or back to the request to connect
 * that they signed in for; anyone else gets the sign-in screen.
 */
function Start() {
  const session = useAnswer(loadSession);
  const navigate = useNavigate();
  const signedOut = session.state === 'refused' && session.refusal === 'signed-out';
  const chapters = session.state === 'ready' ? session.data.chapters : undefined;
  useEffect(() => {
    if (signedOut) {
      clearLastPlace(hasPendingProposalReturn() ? { keepSessionProposal: true } : undefined);
      return;
    }
    const list = chapters ?? [];
    const [first] = list;
    if (!first) {
      if (chapters?.length === 0) clearLastPlace();
      return;
    }
    // Signed in at `/` without returning to a proposal: wipe any leftover proposal draft from this tab.
    clearPendingProposalDrafts();
    // The chapter that last invited this person in this browser, once, or their first by name.
    let invitedSlug: string | null = null;
    try {
      invitedSlug = localStorage.getItem(invitedTo);
      localStorage.removeItem(invitedTo);
    } catch {
      // Storage may be unavailable.
    }
    const invited = list.find(({ slug }) => slug === invitedSlug);
    const kept = requestKept();
    if (kept) {
      location.replace(kept);
      return;
    }
    const goHome = () => {
      void navigate({ to: '/$chapter/$place', params: home(invited ?? first), replace: true });
    };
    if (!invited && shouldResumeLastPlace(location.search, isStandalone())) {
      const saved = readLastPlaceFor(list.map(({ slug }) => slug));
      if (saved) {
        let cancelled = false;
        void verifyLastPlace(saved, loadChapterMe, () => cancelled).then((path) => {
          if (cancelled) return;
          if (path) void router.navigate({ href: path, replace: true });
          else goHome();
        });
        return () => {
          cancelled = true;
        };
      }
    }
    // In the page, without loading it anew: the chapter's shell takes the waiting card's place.
    goHome();
  }, [chapters, navigate, signedOut]);

  if (session.state === 'refused' && session.refusal === 'failed') {
    return <CouldNotLoad retry={session.retry} />;
  }
  // Signed in and in no chapter: removed or paused by a lead, or, in the local app, somebody who
  // joined a demo chapter that a reset loaded again without them. They can only sign out.
  if (chapters?.length === 0) {
    return (
      <Centred>
        <Notice title={text.noChapter.title} action={<SignOut />}>
          <p className="text-body-sm text-ink-soft">{text.noChapter.says}</p>
        </Notice>
      </Centred>
    );
  }
  // Signed out, the sign-in screen. While the answer is on its way, and on the way to the chapter,
  // it waits: the logo and an empty card.
  return <SignInScreen waiting={session.state === 'loading' || Boolean(chapters?.length)} />;
}

const home = ({ slug }: { slug: string }) => ({ chapter: slug, place: 'home' });

// What each address shows. `/authorize` is where an app such as Claude sends a person to approve
// its access, `/sign-in` is where a sign-in link leads and `/invitation` where an invitation's
// does. Every other address is a chapter's, `/<chapter>/…`, and stands in that chapter's shell:
// its places, a member's own profile, its invitations, its settings, its teams and each team's
// page, a task and the form for a new one, its people and another member's page, and words of
// their own for anything else there.
// `/` is the way in.
const root = createRootRoute();
const chapter = createRoute({
  getParentRoute: () => root,
  path: '$chapter',
  beforeLoad: ({ params }) => {
    prefetchChapterMe(params.chapter);
  },
  component: Chapter,
  notFoundComponent: NoPageHere,
});
const place = createRoute({
  getParentRoute: () => chapter,
  path: '$place',
  beforeLoad: ({ params }) => {
    // Only public code loads alongside the chapter check so Home, Board, Focus and Rank avoid a
    // /me -> chunk waterfall on 4G. Private data is still fetched only after ChapterShell verifies
    // membership.
    if (params.place === 'home') void loadHomeScreen().catch(() => undefined);
    else if (params.place === 'board') void loadBoardScreen().catch(() => undefined);
    else if (params.place === 'focus') void loadFocusScreen().catch(() => undefined);
    else if (params.place === 'rank') void loadRankScreen().catch(() => undefined);
  },
  loader: ({ params }) => {
    if (params.place === 'home')
      return Promise.all([
        loadHomeScreen().catch(() => undefined),
        waitForPrefetchedChapterMe(params.chapter, 300),
      ]).then(() => undefined);
    if (params.place === 'focus')
      return loadFocusScreen().then(
        () => undefined,
        () => undefined,
      );
    if (params.place === 'rank')
      return loadRankScreen().then(
        () => undefined,
        () => undefined,
      );
    return undefined;
  },
  component: Place,
});
const person = createRoute({
  getParentRoute: () => chapter,
  path: 'people/$id',
  loader: () => import('./profile/profile-screens'),
  component: Person,
});

// Each component reads its address by the route's id, and says what it returns: a route that
// named itself here would leave its own type unknown.
/** A shell of its own for each chapter: nothing one chapter answered is kept for another. */
function Chapter(): ReactNode {
  const { chapter: slug } = getRouteApi('/$chapter').useParams();
  return <ChapterShell key={slug} chapter={slug} />;
}
function Place(): ReactNode {
  const { place: name } = getRouteApi('/$chapter/$place').useParams();
  // Read here, where the shell reads its address already, so that Rank's own code reads none.
  const onSeason = useLocation({ select: ({ state }) => state.season ?? false });
  if (!isPlace(name)) return <NoPageHere />;
  if (name === 'events')
    return (
      <Suspense fallback={<LoadingCard />}>
        <EventsScreen />
      </Suspense>
    );
  if (name === 'playbooks') return <PlaybookScreen />;
  if (name === 'board')
    return (
      <Suspense fallback={<BoardOpening />}>
        <BoardScreen />
      </Suspense>
    );
  if (name === 'focus')
    return (
      <Suspense fallback={<LoadingCard />}>
        <FocusScreen />
      </Suspense>
    );
  if (name === 'rank')
    return (
      <Suspense fallback={<LoadingCard />}>
        <RankScreen onSeason={onSeason} />
      </Suspense>
    );
  if (name === 'growth')
    return (
      <Suspense fallback={<LoadingCard />}>
        <GrowthScreen />
      </Suspense>
    );
  return (
    <Suspense fallback={homeWaiting}>
      <HomeScreen />
    </Suspense>
  );
}
function Task(): ReactNode {
  const { id } = getRouteApi('/$chapter/task/$id').useParams();
  return (
    <NotificationDestination kind="task" id={id}>
      <TaskScreen key={id} id={id} />
    </NotificationDestination>
  );
}
function StopEmail(): ReactNode {
  const { Unsubscribe } = getRouteApi('/settings/unsubscribe').useLoaderData();
  const token = useLocation({ select: ({ hash }) => hash });
  return <Unsubscribe token={token} />;
}
function Publication(): ReactNode {
  const { id } = getRouteApi('/$chapter/publications/$id').useParams();
  const { member } = useMe();
  return (
    <ReadingDestination key={member.id + ':' + id} kind="publication" id={id}>
      {(layout) => (
        <Suspense fallback={<LoadingCard />}>
          <PublicationScreen id={id} layout={layout} />
        </Suspense>
      )}
    </ReadingDestination>
  );
}
function ReadingDestination({
  kind,
  id,
  children,
}: {
  kind: 'member' | 'publication';
  id: string;
  children: (layout: ReturnType<typeof useReadingLayout>) => ReactNode;
}) {
  const layout = useReadingLayout();
  return (
    <ReadingLayout value={layout}>
      <NotificationDestination kind={kind} id={id}>
        {children(layout)}
      </NotificationDestination>
    </ReadingLayout>
  );
}
function Team(): ReactNode {
  const route = getRouteApi('/$chapter/teams/$team');
  const { team: id } = route.useParams();
  return (
    <Suspense fallback={<TeamsWaiting detail />}>
      <TeamScreen key={id} id={id} />
    </Suspense>
  );
}
function XpCorrection(): ReactNode {
  const { id } = getRouteApi('/$chapter/people/$id/xp').useParams();
  const { member } = useMe();
  return (
    <Suspense fallback={<LoadingCard />}>
      <XpCorrectionScreen key={member.id + ':' + id} id={id} />
    </Suspense>
  );
}
function Person(): ReactNode {
  const route = getRouteApi('/$chapter/people/$id');
  const { id } = route.useParams();
  const { PersonScreen } = route.useLoaderData();
  const { member } = useMe();
  return (
    <ReadingDestination key={member.id + ':' + id} kind="member" id={id}>
      {(layout) => <PersonScreen id={id} layout={layout} />}
    </ReadingDestination>
  );
}

// Each route is made apart from the tree: made inside `addChildren`, a route loses its address's
// type to the list's.
const start = createRoute({ getParentRoute: () => root, path: '/', component: Start });
const consent = createRoute({
  getParentRoute: () => root,
  path: 'authorize',
  component: () => (
    <Suspense fallback={<p className="sr-only">{text.load.waiting}</p>}>
      <ConsentScreen />
    </Suspense>
  ),
});
const unsubscribe = createRoute({
  getParentRoute: () => root,
  path: 'settings/unsubscribe',
  loader: () => import('./notifications/mail-preferences'),
  component: StopEmail,
});
const signIn = createRoute({
  getParentRoute: () => root,
  path: 'sign-in',
  loader: () => import('./sign-in-link-screen'),
  pendingComponent: () => <SignInScreen waiting />,
  component: () => {
    const { SignInLinkScreen } = getRouteApi('/sign-in').useLoaderData();
    return <SignInLinkScreen />;
  },
});
const invitation = createRoute({
  getParentRoute: () => root,
  path: 'invitation',
  loader: () => import('./invitation-screen'),
  pendingComponent: () => <p className="sr-only">{text.load.waiting}</p>,
  component: () => {
    const { InvitationScreen } = getRouteApi('/invitation').useLoaderData();
    return <InvitationScreen />;
  },
});
const privacy = createRoute({
  getParentRoute: () => root,
  path: 'privacy',
  loader: () => import('./privacy/privacy-screen'),
  component: () => {
    const { PrivacyScreen } = getRouteApi('/privacy').useLoaderData();
    return <PrivacyScreen />;
  },
});
const chapterHome = createRoute({
  getParentRoute: () => chapter,
  path: '/',
  // Said, not inferred: the redirect's own type reads the whole tree, this route included.
  beforeLoad: ({ params, location }): never => {
    // Previously issued stop links have a full token in the fragment. Without it this is a chapter.
    if (
      params.chapter === 'unsubscribe' &&
      signInLinkSchema.safeParse({ token: location.hash }).success
    ) {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's own way to redirect
      throw redirect({ to: '/settings/unsubscribe', hash: location.hash, replace: true });
    }
    // eslint-disable-next-line @typescript-eslint/only-throw-error -- the router's own way to redirect
    throw redirect({
      to: '/$chapter/$place',
      params: home({ slug: params.chapter }),
      replace: true,
    });
  },
});
const notificationList = createRoute({
  getParentRoute: () => chapter,
  path: 'notifications',
  loader: () => import('./notifications/inbox-screen'),
  component: () => {
    const { NotificationsScreen } = getRouteApi('/$chapter/notifications').useLoaderData();
    return <NotificationsScreen />;
  },
});
const notification = createRoute({
  getParentRoute: () => chapter,
  path: 'notifications/$id',
  validateSearch: (search) => ({
    recipient: typeof search.recipient === 'string' ? search.recipient : undefined,
  }),
  component: () => {
    const route = getRouteApi('/$chapter/notifications/$id');
    const { id } = route.useParams();
    const { recipient } = route.useSearch();
    return <OpenNotification key={id + ':' + (recipient ?? '')} id={id} forMember={recipient} />;
  },
});
const profile = createRoute({
  getParentRoute: () => chapter,
  path: 'profile',
  loader: () => import('./profile/profile-screens'),
  component: () => {
    const { ProfileScreen } = getRouteApi('/$chapter/profile').useLoaderData();
    return <ProfileScreen />;
  },
});
const connectClaude = createRoute({
  getParentRoute: () => chapter,
  path: 'profile/claude',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <ConnectClaudeScreen />
    </Suspense>
  ),
});
const invitations = createRoute({
  getParentRoute: () => chapter,
  path: 'invitations',
  loader: () => import('./invitations/invitations-screen'),
  component: () => {
    const { InvitationsScreen } = getRouteApi('/$chapter/invitations').useLoaderData();
    return <InvitationsScreen />;
  },
});
const onboarding = createRoute({
  getParentRoute: () => chapter,
  path: 'onboarding',
  loader: () => import('./onboarding-screen'),
  component: () => {
    const { OnboardingScreen } = getRouteApi('/$chapter/onboarding').useLoaderData();
    return <OnboardingScreen />;
  },
});
const settings = createRoute({
  getParentRoute: () => chapter,
  path: 'settings',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <SettingsScreen />
    </Suspense>
  ),
});
const settingsImport = createRoute({
  getParentRoute: () => chapter,
  path: 'settings/import',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <ImportScreen />
    </Suspense>
  ),
});
const health = createRoute({
  getParentRoute: () => chapter,
  path: 'health',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <HealthScreen />
    </Suspense>
  ),
});
// The session a member is in (story 7.1): the one screen of a chapter the shell draws alone. While
// its code arrives the window stays empty, as the shell leaves it while the chapter is asked for:
// the first thing drawn is the card's own shape.
const session = createRoute({
  getParentRoute: () => chapter,
  path: 'session',
  beforeLoad: () => {
    void loadSessionScreen().catch(() => undefined);
  },
  loader: () =>
    loadSessionScreen().then(
      () => undefined,
      () => undefined,
    ),
  component: () => (
    <Suspense fallback={<p className="sr-only">{text.load.waiting}</p>}>
      <SessionScreen />
    </Suspense>
  ),
});
// A member's own week (story 7.4), which the Focus place leads to.
const week = createRoute({
  getParentRoute: () => chapter,
  path: 'week',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <WeekScreen />
    </Suspense>
  ),
});
// A member's own XP history (story 8.1), which Home leads to.
const xpHistory = createRoute({
  getParentRoute: () => chapter,
  path: 'xp',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <XpHistoryScreen />
    </Suspense>
  ),
});
// A lead's page that starts a season of Rank (story 8.4), which Rank's Season tab leads to.
const newSeason = createRoute({
  getParentRoute: () => chapter,
  path: 'seasons/new',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <SeasonScreen />
    </Suspense>
  ),
});
// The chapter's perks (story 8.5), which Rank leads to, and a lead's page that lists one.
const perks = createRoute({
  getParentRoute: () => chapter,
  path: 'perks',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <PerksScreen />
    </Suspense>
  ),
});
const newPerk = createRoute({
  getParentRoute: () => chapter,
  path: 'perks/new',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <PerkScreen />
    </Suspense>
  ),
});
// A member's shared Growth record read by a lead (story 9.1).
const sharedRecord = createRoute({
  getParentRoute: () => chapter,
  path: 'growth/shared/$id',
  component: () => {
    const { id } = getRouteApi('/$chapter/growth/shared/$id').useParams();
    return (
      <Suspense fallback={<LoadingCard />}>
        <SharedRecordScreen key={id} id={id} />
      </Suspense>
    );
  },
});
// Season goals (story 9.2), under Growth.
const growthGoals = createRoute({
  getParentRoute: () => chapter,
  path: 'growth/goals',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <GoalsScreen />
    </Suspense>
  ),
});
// 1:1s (story 9.3), under Growth.
const oneOnOnesRoute = createRoute({
  getParentRoute: () => chapter,
  path: 'growth/one-on-ones',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <OneOnOnesScreen />
    </Suspense>
  ),
});
const oneOnOneDetailRoute = createRoute({
  getParentRoute: () => chapter,
  path: 'growth/one-on-ones/$id',
  component: () => {
    const { id } = getRouteApi('/$chapter/growth/one-on-ones/$id').useParams();
    const { member } = useMe();
    return (
      <Suspense fallback={<LoadingCard />}>
        <OneOnOneDetailScreen key={member.id + ':' + id} id={id} />
      </Suspense>
    );
  },
});
// Opportunities shared in the chapter (story 9.4), under Growth.
const opportunities = createRoute({
  getParentRoute: () => chapter,
  path: 'growth/opportunities',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <OpportunitiesScreen />
    </Suspense>
  ),
});
// App feedback (story 10.1), opened from any screen with the originating path attached.
const feedback = createRoute({
  getParentRoute: () => chapter,
  path: 'feedback',
  validateSearch: (search) => ({
    from: typeof search.from === 'string' ? search.from : undefined,
  }),
  component: () => {
    const { from } = getRouteApi('/$chapter/feedback').useSearch();
    return (
      <NotificationDestination kind="feedback" id="feedback">
        <Suspense fallback={<LoadingCard />}>
          <FeedbackScreen from={from} />
        </Suspense>
      </NotificationDestination>
    );
  },
});
// Chapter-wide search (story 4.5; N9), lazy-loaded so the shell bundle stays under budget.
const searchRoute = createRoute({
  getParentRoute: () => chapter,
  path: 'search',
  beforeLoad: () => {
    void loadSearchScreen().catch(() => undefined);
  },
  validateSearch: (search): { q?: string } =>
    typeof search.q === 'string' && search.q ? { q: search.q } : {},
  component: () => {
    const { q } = getRouteApi('/$chapter/search').useSearch();
    return (
      <Suspense fallback={<LoadingCard />}>
        <SearchScreen initialQuery={q ?? ''} />
      </Suspense>
    );
  },
});
// A lead's correction of one member's XP, which the People page's Change leads to.
const xpCorrection = createRoute({
  getParentRoute: () => chapter,
  path: 'people/$id/xp',
  component: XpCorrection,
});
const teams = createRoute({
  getParentRoute: () => chapter,
  path: 'teams',
  component: () => (
    <Suspense fallback={<TeamsWaiting />}>
      <TeamsScreen />
    </Suspense>
  ),
});
function ChapterDownloadFailed() {
  return (
    <Card>
      <CouldNotLoadNotice
        retry={() => {
          location.reload();
        }}
      />
    </Card>
  );
}
const team = createRoute({
  getParentRoute: () => chapter,
  path: 'teams/$team',
  component: Team,
});
// A new task has an address of its own, which the router tries before a task's id.
const newTask = createRoute({
  getParentRoute: () => chapter,
  path: 'task/new',
  beforeLoad: () => {
    void loadTaskScreen().catch(() => undefined);
  },
  component: () => <TaskScreen />,
});
const task = createRoute({
  getParentRoute: () => chapter,
  path: 'task/$id',
  beforeLoad: () => {
    // Public task screen code downloads in parallel with /me; task data still waits for membership.
    void loadTaskScreen().catch(() => undefined);
  },
  component: Task,
});
const playbook = createRoute({
  getParentRoute: () => chapter,
  path: 'playbooks/$id',
  component: () => {
    const { id } = getRouteApi('/$chapter/playbooks/$id').useParams();
    return (
      <NotificationDestination kind="playbook" id={id}>
        <PlaybookScreen key={id} id={id} />
      </NotificationDestination>
    );
  },
});
const guideEditor = createRoute({
  getParentRoute: () => chapter,
  path: 'playbooks/$id/edit',
  component: () => {
    const { id } = getRouteApi('/$chapter/playbooks/$id/edit').useParams();
    return <PlaybookScreen key={id} id={id} mode="edit" />;
  },
});
const newGuide = createRoute({
  getParentRoute: () => chapter,
  path: 'playbooks/new',
  component: () => <PlaybookScreen mode="new" />,
});
const guideHistory = createRoute({
  getParentRoute: () => chapter,
  path: 'playbooks/$id/history',
  component: () => {
    const { id } = getRouteApi('/$chapter/playbooks/$id/history').useParams();
    return <PlaybookScreen key={id} id={id} mode="history" />;
  },
});
const reviews = createRoute({
  getParentRoute: () => chapter,
  path: 'events/review/{-$id}',
  component: () => {
    const { id } = getRouteApi('/$chapter/events/review/{-$id}').useParams();
    return (
      <Suspense fallback={<LoadingCard />}>
        <PlanningPage desk="proposal-reviews" id={id} />
      </Suspense>
    );
  },
});
const drafts = createRoute({
  getParentRoute: () => chapter,
  path: 'events/drafts/{-$id}',
  component: () => {
    const { id } = getRouteApi('/$chapter/events/drafts/{-$id}').useParams();
    return (
      <Suspense fallback={<LoadingCard />}>
        <PlanningPage desk="event-drafts" id={id} />
      </Suspense>
    );
  },
});
const myProposals = createRoute({
  getParentRoute: () => chapter,
  path: 'events/proposals',
  component: () => <ProposalScreen mode="list" />,
});
const newProposal = createRoute({
  getParentRoute: () => chapter,
  path: 'events/proposals/new',
  component: () => <ProposalScreen mode="form" />,
});
const proposalDetail = createRoute({
  getParentRoute: () => chapter,
  path: 'events/proposals/$id',
  component: () => {
    const { id } = getRouteApi('/$chapter/events/proposals/$id').useParams();
    return <ProposalScreen key={id} mode="detail" id={id} />;
  },
});
const event = createRoute({
  getParentRoute: () => chapter,
  path: 'events/$id',
  component: () => {
    const { id } = getRouteApi('/$chapter/events/$id').useParams();
    return (
      <NotificationDestination kind="scheduled-event" id={id}>
        <Suspense fallback={<LoadingCard />}>
          <EventScreen key={id} id={id} />
        </Suspense>
      </NotificationDestination>
    );
  },
});
const crew = createRoute({
  getParentRoute: () => chapter,
  path: 'events/$id/crew',
  beforeLoad: () => {
    // Only public code loads alongside the chapter check. The lazy screen handles import
    // failures on render, and starts the member-bound crew read once mounted.
    void loadCrewScreen().catch(() => undefined);
  },
  component: () => {
    const { id } = getRouteApi('/$chapter/events/$id/crew').useParams();
    return (
      <NotificationDestination kind="wrap-up" id={id}>
        <Suspense fallback={<CrewOpening />}>
          <CrewScreen key={id} id={id} />
        </Suspense>
      </NotificationDestination>
    );
  },
});
const publication = createRoute({
  getParentRoute: () => chapter,
  path: 'publications/$id',
  component: Publication,
});
const partnersRoute = createRoute({
  getParentRoute: () => chapter,
  path: 'partners',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <PartnersScreen />
    </Suspense>
  ),
});
const partnerDetailRoute = createRoute({
  getParentRoute: () => chapter,
  path: 'partners/$id',
  component: () => {
    const { id } = getRouteApi('/$chapter/partners/$id').useParams();
    return (
      <NotificationDestination kind="partner" id={id}>
        <Suspense fallback={<LoadingCard />}>
          <PartnerDetailScreen key={id} id={id} />
        </Suspense>
      </NotificationDestination>
    );
  },
});
const peopleOfChapter = createRoute({
  getParentRoute: () => chapter,
  path: 'people',
  loader: () => import('./people/people-screen'),
  component: () => {
    const { PeopleScreen } = getRouteApi('/$chapter/people').useLoaderData();
    return <PeopleScreen />;
  },
});
const whatsNewRoute = createRoute({
  getParentRoute: () => chapter,
  path: 'whats-new',
  component: () => (
    <Suspense fallback={<LoadingCard />}>
      <WhatsNewScreen />
    </Suspense>
  ),
});
const routes = root.addChildren([
  start,
  privacy,
  consent,
  unsubscribe,
  signIn,
  invitation,
  chapter.addChildren([
    chapterHome,
    notificationList,
    notification,
    place,
    profile,
    whatsNewRoute,
    connectClaude,
    invitations,
    settings,
    settingsImport,
    health,
    onboarding,
    session,
    week,
    xpHistory,
    xpCorrection,
    newSeason,
    perks,
    newPerk,
    sharedRecord,
    growthGoals,
    oneOnOnesRoute,
    oneOnOneDetailRoute,
    opportunities,
    feedback,
    searchRoute,
    partnersRoute,
    partnerDetailRoute,
    teams,
    team,
    newTask,
    task,
    event,
    crew,
    myProposals,
    reviews,
    drafts,
    newProposal,
    proposalDetail,
    publication,
    playbook,
    newGuide,
    guideEditor,
    guideHistory,
    peopleOfChapter,
    person,
  ]),
]);

// A window that loads the page anew, or goes back, finds the screen where it was.
const router = createRouter({ routeTree: routes, scrollRestoration: true });

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
  /** What a step in the history may carry beside its address: that a press on a row led to it (`tasks/board-columns.tsx`). */
  interface HistoryState {
    pressed?: true | 'ifUnclaimed';
    notification?: string;
    notificationMember?: string;
    /** Router key of the original notice before the bell replaced it with the record. */
    notificationEntry?: string;
    /** The destination returned by the first successful inbox acknowledgement. */
    notificationTarget?: NotificationTarget;
    more?: string | true;
    /** The member whose Change on People takes the keyboard: a correction of their XP led back (story 8.1). */
    changeOf?: string;
    /** Rank opens on its season, with the keyboard on its tab: a lead's page for one led back (story 8.4). */
    season?: true;
    /** Focus opens ready to type what to work on: the command palette's Start a focus session led here (story 12.9). */
    startSession?: number;
  }
}

/** Starts initial route matching and prefetches before React mounts the tree. */
export function startRouter(): void {
  void router.load();
}

/** The app: the screen of the address, and every way from one screen to the next in the page. */
export function App() {
  useEffect(() => listenForSessionWipe(), []);
  return <RouterProvider router={router} />;
}
