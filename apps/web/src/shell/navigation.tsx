import { can, type Me } from '@nucleate/shared';
import { Link, useLocation, useMatches, useParams, useRouter } from '@tanstack/react-router';
import {
  Activity,
  BookOpen,
  CalendarDays,
  Contact,
  Ellipsis,
  Handshake,
  House,
  MailPlus,
  ListChecks,
  Settings,
  SquareKanban,
  Sprout,
  Timer,
  Trophy,
  UserRound,
  UsersRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, type ReactNode } from 'react';
import { photoAt } from '../api';
import { SignOut } from '../home-screen';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Sheet } from '../ui/sheet';
import { Symbol } from '../ui/symbol';

/** The places of a chapter, in the order of the rail. The first four are in a phone's bar. */
export const places = ['home', 'board', 'focus', 'rank', 'events', 'playbooks', 'growth'] as const;
export type Place = (typeof places)[number];
export const isPlace = (place: string): place is Place => places.some((one) => one === place);

const icons: Record<Place, LucideIcon> = {
  home: House,
  board: SquareKanban,
  focus: Timer,
  rank: Trophy,
  events: CalendarDays,
  playbooks: BookOpen,
  growth: Sprout,
};

// The look of every way to a place. The place the member is in is marked by a black pill around
// its icon, which is a shape as well as a colour, and by `aria-current`, which Link sets.
// Its focus ring is inside its edge, so that the window's foot never cuts it under the bar. In the
// rail, in a window under 664 pixels high, it is 12 pixels shorter: with less room between the
// places and around the foot, all seven and the foot fit a window 560 pixels high, the symbol's
// clear space kept, and nothing lies over another. A phone's bar keeps its room in any window.
const item =
  'group flex min-h-control flex-col items-center justify-center gap-4 sm:short:gap-0 rounded-field px-4 py-8 sm:short:py-4 text-caption text-ink-soft ease-brand hover:bg-line focus-visible:-outline-offset-2 motion-safe:transition motion-safe:duration-fast aria-[current]:text-ink';
const pill =
  'flex h-32 w-48 items-center justify-center rounded-control text-ink group-aria-[current]:bg-ink group-aria-[current]:text-surface';

// In the middle of a phone's bar, Focus is a black disc raised over the bar's edge, where sessions
// will start (Epic 7). Marked, it has a black ring around it, a white one between.
// The keyboard's ring is around the disc too, outside the marked one.
const disc =
  'flex size-48 -mt-16 items-center justify-center rounded-control bg-ink text-surface shadow-card group-aria-[current]:ring-2 group-aria-[current]:ring-ink group-aria-[current]:ring-offset-2 group-aria-[current]:ring-offset-surface group-focus-visible:outline-2 group-focus-visible:outline-offset-4 group-focus-visible:outline-ink group-focus-visible:outline-solid';

/** A way to one place: its icon over its name, or in a raised disc. */
function PlaceLink({
  chapter,
  place,
  raised = false,
}: {
  chapter: string;
  place: Place;
  raised?: boolean;
}) {
  const Glyph = icons[place];
  // A task is a part of Board: Board is marked while one is open, as More is for what is behind
  // it, Focus while a member's week is (story 7.4), Home while their XP history is (story 8.1), and
  // Rank while a lead's page that starts a season is (story 8.4), and Perks and its page (story 8.5).
  const { route } = useWhere();
  const within =
    (place === 'board' && route === '/$chapter/task/$id') ||
    (place === 'board' && route === '/$chapter/task/new') ||
    (place === 'events' && (route?.startsWith('/$chapter/events/') ?? false)) ||
    (place === 'playbooks' && (route?.startsWith('/$chapter/playbooks/') ?? false)) ||
    (place === 'home' && route === '/$chapter/publications/$id') ||
    (place === 'home' && route === '/$chapter/xp') ||
    (place === 'focus' && route === '/$chapter/week') ||
    (place === 'rank' && route === '/$chapter/seasons/new') ||
    (place === 'rank' && (route?.startsWith('/$chapter/perks') ?? false)) ||
    (place === 'growth' && (route?.startsWith('/$chapter/growth/') ?? false));
  return (
    <Link
      to="/$chapter/$place"
      params={{ chapter, place }}
      // Only added: on Board itself the link marks itself, as every place's does.
      {...(within && { 'aria-current': true })}
      className={`${item} ${raised ? 'focus-visible:outline-none' : ''}`}
    >
      <span className={raised ? disc : pill}>
        <Glyph aria-hidden className="size-24" strokeWidth={1.5} />
      </span>
      {text.places[place].name}
    </Link>
  );
}

/** Whether the sheet behind More is open: it is a step of its own in the browser's history. */
export function useMoreSheet() {
  const router = useRouter();
  const open = useLocation({ select: ({ state }) => 'more' in state });
  const location = useLocation({ select: ({ href }) => href });
  // A step back is under way: a second way of closing in the same moment, a double tap on the
  // dimmed page or Close and then Escape, must not take a second step, out of the page it was on.
  const leaving = useRef(false);
  useEffect(() => {
    leaving.current = false;
  }, [open]);
  return {
    open,
    // A step in the history, through the router, which would otherwise take it for a new page and
    // scroll to the top: the page behind the sheet stays where it was.
    show: () => {
      void router.navigate({
        href: location,
        state: (now) => ({ ...now, more: now.__TSR_key ?? now.key ?? true }),
        resetScroll: false,
      });
    },
    hide: () => {
      if (leaving.current || !('more' in router.history.location.state)) return;
      leaving.current = true;
      router.history.back();
    },
  };
}

/** Where in the chapter the address is, as the router matched it. */
export function useWhere() {
  const { chapter = '', place } = useParams({ strict: false });
  const route = useMatches({ select: (matches) => matches.at(-1)?.routeId });
  return {
    chapter,
    place:
      (route?.startsWith('/$chapter/playbooks/') ?? false)
        ? 'playbooks'
        : route?.startsWith('/$chapter/events/')
          ? 'events'
          : route?.startsWith('/$chapter/growth/')
            ? 'growth'
            : place,
    route,
  };
}
type Where = ReturnType<typeof useWhere>;

/**
 * The button that opens the sheet: in the rail the member's photo, in the bar three dots. It is
 * marked while the member is in a place behind it.
 */
function MoreButton({ icon, inside }: { icon: ReactNode; inside: (where: Where) => boolean }) {
  const { show } = useMoreSheet();
  const marked = inside(useWhere());
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      aria-current={marked || undefined}
      onClick={show}
      className={`${item} w-full cursor-pointer`}
    >
      <span className={pill}>{icon}</span>
      {text.shell.more}
    </button>
  );
}

// Behind More, on every screen: the chapter's pages and the member's own. The leads' pages to come
// stand here too (question Q13).
const behindMore = ({ route }: Where) =>
  route === '/$chapter/people' ||
  route === '/$chapter/teams' ||
  route === '/$chapter/teams/$team' ||
  route === '/$chapter/profile' ||
  route === '/$chapter/profile/claude' ||
  route === '/$chapter/whats-new' ||
  route === '/$chapter/invitations' ||
  route === '/$chapter/settings' ||
  route === '/$chapter/settings/import' ||
  route === '/$chapter/health' ||
  route === '/$chapter/onboarding' ||
  route === '/$chapter/partners' ||
  route === '/$chapter/partners/$id' ||
  route === '/$chapter/people/$id' ||
  route === '/$chapter/people/$id/xp';

// The rail lies in a layer above the page beside it, which scrolls while the rail stands still.

/**
 * The rail, on a computer: the symbol at the top, the seven places, and the member's photo at the
 * foot, which opens the sheet.
 */
export function Rail({ me }: { me: Me | undefined }) {
  const { chapter } = useWhere();
  return (
    <aside className="fixed inset-y-0 left-0 z-10 hidden w-96 flex-col items-center overflow-y-auto border-r border-line bg-surface pl-safe sm:flex">
      <Symbol />
      <nav aria-label={text.shell.places} className="grid w-full gap-4 px-8 short:gap-0">
        {places.map((place) => (
          <PlaceLink key={place} chapter={chapter} place={place} />
        ))}
      </nav>
      {/* Not drawn until it is known who the member is, so that nothing in it changes then. */}
      {/* The only way to the member's own pages and Sign out on a computer: in a window too short
          for the whole rail, the rail scrolls and the foot comes last, over nothing. */}
      <div className="mt-auto w-full px-8 py-16 short:py-8">
        {me && (
          <MoreButton
            inside={behindMore}
            icon={
              <Avatar
                size="small"
                name={me.member.name}
                src={photoAt(chapter, me.member.photo)}
                alt=""
              />
            }
          />
        )}
      </div>
    </aside>
  );
}

/**
 * The bar, on a phone: Home, Board, Focus in the middle, Rank, and More, which comes when it is
 * known who the member is, as in the rail: a sheet of a member nobody knows could not open.
 */
export function Bar({ me }: { me: Me | undefined }) {
  const { chapter } = useWhere();
  const [home, board, focus, rank, ...rest] = places;
  return (
    <nav
      data-bar
      aria-label={text.shell.places}
      className="fixed inset-x-0 bottom-0 grid grid-cols-5 border-t border-line bg-surface px-8 pb-safe sm:hidden"
    >
      {[home, board, focus, rank].map((place) => (
        <PlaceLink key={place} chapter={chapter} place={place} raised={place === focus} />
      ))}
      {me ? (
        <MoreButton
          inside={(where) => rest.some((place) => place === where.place) || behindMore(where)}
          icon={<Ellipsis aria-hidden className="size-24" strokeWidth={1.5} />}
        />
      ) : (
        // Its room is kept, so that nothing in the bar moves when it comes.
        <span />
      )}
    </nav>
  );
}

// A way in the sheet. In a window under 664 pixels high the sheet switches to two columns of
// 44-pixel targets with tighter padding, so that everything a lead is offered on a phone of 320
// by 568, down to Sign out, stands whole in the window with nothing left to scroll to.
const row =
  'flex min-h-control short:min-h-control-dense min-w-0 items-center gap-12 short:gap-8 rounded-field px-12 short:px-8 short:py-4 text-body short:text-body-sm ease-brand hover:bg-line motion-safe:transition motion-safe:duration-fast aria-[current]:bg-line';
const rows = 'grid grid-cols-1 gap-4 short:grid-cols-2 short:gap-4';

/** A way somewhere from the sheet. It takes the sheet's place in the history, so Back skips it. */
function Row({ icon: Glyph, children, ...to }: { icon: LucideIcon; children: string } & Go) {
  return (
    <Link {...to} replace className={row}>
      <Glyph aria-hidden className="size-24 shrink-0" strokeWidth={1.5} />
      <span className="min-w-0 break-words">{children}</span>
    </Link>
  );
}
type Go =
  | { to: '/$chapter/$place'; params: { chapter: string; place: Place } }
  | {
      to: `/$chapter/${'people' | 'teams' | 'profile' | 'invitations' | 'settings' | 'health' | 'onboarding' | 'partners'}`;
      params: { chapter: string };
    };

/**
 * What is behind More: the member, on a phone the places that are not in its bar, and everywhere
 * the chapter's pages, People first, the member's own pages, the
 * pages their role opens, and Sign out.
 */
export function MoreSheet({ me: { member, chapter } }: { me: Me }) {
  const { open, hide } = useMoreSheet();
  const params = { chapter: chapter.slug };
  return (
    <Sheet label={text.shell.more} open={open} onClose={hide}>
      {open && (
        <div className="grid grid-cols-1 gap-16 short:gap-8">
          <div className="flex items-start gap-12">
            <Avatar name={member.name} src={photoAt(chapter.slug, member.photo)} alt="" />
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-4 self-center">
              <p className="text-title-sm break-words">{member.name}</p>
              <p className="text-body-sm break-words text-ink-soft">
                {text.shell.roleIn(text.roleName[member.role], chapter.name)}
              </p>
            </div>
            <button
              type="button"
              aria-label={text.shell.close}
              onClick={hide}
              className="flex size-control-dense shrink-0 cursor-pointer items-center justify-center rounded-control hover:bg-line"
            >
              <X aria-hidden className="size-24" strokeWidth={1.5} />
            </button>
          </div>
          <ul className={rows}>
            {places.slice(4).map((place) => (
              <li key={place} className="grid min-w-0 sm:hidden">
                <Row icon={icons[place]} to="/$chapter/$place" params={{ ...params, place }}>
                  {text.places[place].name}
                </Row>
              </li>
            ))}
            <li className="grid min-w-0">
              <Row icon={Contact} to="/$chapter/people" params={params}>
                {text.people.title}
              </Row>
            </li>
            <li className="grid min-w-0">
              <Row icon={UsersRound} to="/$chapter/teams" params={params}>
                {text.teams.title}
              </Row>
            </li>
          </ul>
          <ul className={`${rows} border-t border-line pt-16 short:pt-8`}>
            <li className="grid min-w-0">
              <Row icon={UserRound} to="/$chapter/profile" params={params}>
                {text.profile.title}
              </Row>
            </li>
            {can(member, 'see-partners', { onPartnershipsTeam: member.onPartnershipsTeam }) && (
              <li className="grid min-w-0">
                <Row icon={Handshake} to="/$chapter/partners" params={params}>
                  {text.partners.title}
                </Row>
              </li>
            )}
            {/* Where no email can be sent, the page could only say so: it is not offered. */}
            {__SIGN_IN_LINKS__ && can(member, 'invite') && (
              <li className="grid min-w-0">
                <Row icon={MailPlus} to="/$chapter/invitations" params={params}>
                  {text.invitations.title}
                </Row>
              </li>
            )}
            {can(member, 'manage-onboarding') && (
              <li className="grid min-w-0">
                <Row icon={ListChecks} to="/$chapter/onboarding" params={params}>
                  {text.onboarding.manage}
                </Row>
              </li>
            )}
            {can(member, 'see-chapter-health') && (
              <li className="grid min-w-0">
                <Row icon={Activity} to="/$chapter/health" params={params}>
                  {text.health.title}
                </Row>
              </li>
            )}
            {can(member, 'change-settings') && (
              <li className="grid min-w-0">
                <Row icon={Settings} to="/$chapter/settings" params={params}>
                  {text.settings.title}
                </Row>
              </li>
            )}
          </ul>
          <SignOut />
        </div>
      )}
    </Sheet>
  );
}
