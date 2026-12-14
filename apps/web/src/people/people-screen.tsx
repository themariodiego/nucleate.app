import {
  can,
  isFoundBy,
  leavesNoLead,
  type MemberChange,
  type Person,
  type Team,
} from '@nucleate/shared';
import { Link, useLocation, useNavigate } from '@tanstack/react-router';
import { useCallback, useContext, useEffect, useRef, useState, type RefObject } from 'react';
import { photoAt } from '../api';
import { NotLoaded } from '../ui/not-loaded';
import { Bar, waitingBlock, waitingLine } from '../ui/skeleton';
import { KeepMe, useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { peopleWords, text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { Field } from '../ui/field';
import {
  giveKeyboardTo,
  keyboardToNeighbourOf,
  oncePerGesture,
  restOfGestureGoesNowhere,
} from '../ui/keyboard';
import { useMemberFocus } from '../ui/member-focus';
import { directoryFocus } from '../ui/directory-focus';
import { VerifiedPanel } from '../ui/verified-panel';
import { Tag } from '../ui/tag';
import { ChangeSheet } from './change-sheet';
import { AwaitingName } from './awaiting-name';
import { usePeople } from './use-people';

const words = peopleWords;
const and = new Intl.ListFormat('en', { type: 'conjunction' });

/**
 * One person of the chapter: their photo, their name as the way to their page, their role (and,
 * to a lead, Paused), their teams, and under them their skills as tags. A lead has one thing beside the name,
 * Change, so that a row keeps its shape on the narrowest phone; what can be changed is in a sheet.
 */
function Row({
  person,
  teams,
  isMe,
  onlyLead,
  onChange,
  takesKeyboard = false,
  onTookKeyboard,
}: {
  person: Person;
  /** The names of the teams they are on, or nothing where that is not known yet. */
  teams: string[] | undefined;
  isMe: boolean;
  onlyLead: boolean;
  onChange: ((pressed: HTMLElement) => void) | undefined;
  /** The row came back after a refused removal, and its Change takes the keyboard again. */
  takesKeyboard?: boolean;
  /** Said once the Change has taken it: it takes it once, as the row returns, and never again. */
  onTookKeyboard?: () => void;
}) {
  const changeButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!takesKeyboard) return;
    changeButton.current?.focus();
    onTookKeyboard?.();
  }, [takesKeyboard, onTookKeyboard]);
  const { chapter } = useMe();
  const { id, name, photo, role, status, skills } = person;
  const about = [text.roleName[role], status === 'paused' && words.paused, isMe && words.you];
  return (
    // In the page's order, and so read: the name, the lines under it, then Change. Drawn in two
    // lines: the photo, the name and Change, and under them the lines and the tags, which take
    // the row's whole width on a phone, where the column beside the photo is too narrow for them.
    <li className="flex flex-wrap items-start gap-x-16 gap-y-4 py-16 first:pt-0 last:pb-0">
      <Avatar size="small" name={name} src={photoAt(chapter.slug, photo)} alt="" />
      <div className="-my-8 grid min-w-0 flex-1 grid-cols-1">
        <Link
          to="/$chapter/people/$id"
          state={{ pressed: 'ifUnclaimed' }}
          params={{ chapter: chapter.slug, id }}
          className="flex min-h-control-dense w-fit max-w-full min-w-control-dense items-center py-8 text-body wrap-anywhere text-ink underline ease-brand hover:no-underline active:text-ink-soft motion-safe:transition-colors motion-safe:duration-fast"
        >
          {name}
        </Link>
      </div>
      <div className="order-2 grid basis-full grid-cols-1 gap-4 sm:pl-48">
        <span className="text-body-sm text-ink-soft">{about.filter(Boolean).join(' · ')}</span>
        {/* A paused member is on no team's list until resumed (story 2.6's projection), and
            "On no team yet" would be untrue of them: the row says nothing of teams, nor for one
            resumed a moment ago until the teams are asked for anew. */}
        {status !== 'paused' && teams && (
          <span className="text-body-sm wrap-anywhere text-ink-soft">
            {teams.length > 0 ? words.onTeams(and.format(teams)) : words.noTeam}
          </span>
        )}
        {onlyLead && <span className="text-body-sm">{words.onlyLead}</span>}
        {skills.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-4">
            {skills.map((skill) => (
              <Tag key={skill}>{skill}</Tag>
            ))}
          </div>
        )}
      </div>
      {onChange && (
        // Its own padding is the gap, and it reaches to the card's edge, as a team's Remove does;
        // pulled in at its head and foot, so that the photo sets the first line's height in every row.
        <div className="order-1 -my-8 -mr-16 shrink-0 max-sm:-mr-card *:focus-visible:-outline-offset-2">
          <Button
            variant="quiet"
            dense
            aria-label={words.changeNamed(name)}
            aria-haspopup="dialog"
            data-person-change={id}
            ref={changeButton}
            {...oncePerGesture(onChange)}
          >
            {words.change}
          </Button>
        </div>
      )}
    </li>
  );
}

/** Three people in grey while the list is on its way: a disc, a name and two lines under it. */
const waiting = (
  <div aria-hidden className="grid grid-cols-1 gap-32">
    {[0, 1, 2].map((at) => (
      <div key={at} className="flex gap-16">
        <span className="size-32 shrink-0 rounded-control bg-line" />
        <div className="grid content-start gap-4">
          <p className="text-body">
            <Bar>{words.listOf(text.home.title)}</Bar>
          </p>
          <p className="text-body-sm">
            <Bar>{words.noTeam}</Bar>
          </p>
        </div>
      </div>
    ))}
  </div>
);

/** The names of the teams each member is on, by member. */
const teamsByMember = (teams: Team[]) => (id: string) =>
  teams.filter(({ members }) => members.includes(id)).map(({ name }) => name);

/**
 * `/<chapter>/people`: everybody in the chapter, for its members, by name, with a search by name or
 * skill that runs in the browser over the list the server answered: a chapter has at most some
 * hundred and fifty people, and every key answers at once. A lead changes a member's role, pauses
 * or resumes them, or removes them, each asked first; the one permissions function says who may,
 * and the server refuses anybody else whatever a screen shows. A paused member is listed to leads
 * alone (answer A22).
 */
export function PeopleScreen() {
  const { chapter, member } = useMe();
  const searchField = useRef<HTMLInputElement>(null);
  const description = useRef<HTMLParagraphElement>(null);
  const [descriptionHeight, setDescriptionHeight] = useState<number>();
  const pendingFocus = useMemberFocus();
  const directory = usePeople(chapter.slug, member.id, () => {
    pendingFocus.remember();
    // Only its size passes to the cover. A first visit uses the neutral sentence's own height.
    if (description.current?.isConnected)
      setDescriptionHeight(description.current.getBoundingClientRect().height);
  });
  const { loaded } = directory;
  // The registration list verifies independently. Keep its original lead's pending form
  // mounted through both reads, and let Search receive deliberate focus while that list waits.
  const [pendingLead, setPendingLead] = useState<string>();
  const viewer = directory.answered?.find((row) => row.id === member.id);
  const lead = viewer && can(viewer, 'manage-members') ? member.id : undefined;
  const verified = loaded.state === 'ready';
  if (verified && lead !== pendingLead) setPendingLead(lead);
  return (
    <>
      <VerifiedPanel
        key={member.id}
        ticket={loaded.guard.ticket}
        data={loaded.state === 'ready' ? directory : undefined}
        resolveFocus={directoryFocus}
        fallback={
          <>
            <Card className="grid gap-24" aria-busy={loaded.state === 'loading' || undefined}>
              <div className="grid gap-8">
                <h1 className="text-title sm:text-title-lg">{words.title}</h1>
                <p style={{ minHeight: descriptionHeight }} className="text-body-sm text-ink-soft">
                  {words.aboutDirectory}
                </p>
              </div>
              {loaded.state === 'loading' ? (
                <div aria-hidden className="grid gap-8">
                  {waitingLine(words.search, 'text-body-sm')}
                  {waitingBlock('h-control rounded-field')}
                </div>
              ) : (
                <NotLoaded says={words.notLoaded} retry={loaded.retry} />
              )}
            </Card>
            {loaded.state === 'loading' && (
              <Card aria-busy>
                <p role="status" className="sr-only">
                  {text.load.waiting}
                </p>
                {waiting}
              </Card>
            )}
          </>
        }
      >
        {(current) => (
          <PeopleDirectory
            directory={current}
            searchField={searchField}
            description={description}
          />
        )}
      </VerifiedPanel>
      {pendingLead === member.id && (
        <AwaitingName
          key={'awaiting-' + member.id}
          chapter={chapter.slug}
          member={member.id}
          verified={verified && lead === member.id}
          focus={pendingFocus}
          returnFocus={() => searchField.current?.focus()}
        />
      )}
    </>
  );
}

function PeopleDirectory({
  directory,
  searchField,
  description,
}: {
  directory: ReturnType<typeof usePeople>;
  searchField: RefObject<HTMLInputElement | null>;
  description: RefObject<HTMLParagraphElement | null>;
}) {
  const { chapter, member } = useMe();
  const navigate = useNavigate();
  const keep = useContext(KeepMe);
  const { people, answered, teams, teamsKnown, change } = directory;
  const [typed, setTyped] = useState('');
  const title = useTitleTakesKeyboard();
  // Who the sheet is about, whether it is open, and the change it was answered with: the sheet
  // closes first, and the change is made once the keyboard has gone back from it.
  const [about, setAbout] = useState<string>();
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState<MemberChange>();
  // The member whose removal was taken back, whose Change takes the keyboard as their row returns,
  // and the member whose XP a lead came back from correcting or not (story 8.1).
  const backFrom = useLocation({ select: ({ state }) => state.changeOf });
  const [returning, setReturning] = useState(backFrom);
  const tookKeyboard = useCallback(() => {
    setReturning(undefined);
  }, []);

  // The member as the server last answered, never as a change under way shows them: a lead whom
  // another lead made a member a moment ago is no lead here any more, and the shell's one copy of
  // them is told so; a lead whose own step down is not made yet keeps every Change, and the
  // keyboard goes back to their own when the sheet closes.
  const mine = answered?.find(({ id }) => id === member.id);
  useEffect(() => {
    if (mine && mine.role !== member.role) keep({ role: mine.role });
  }, [mine, member.role, keep]);
  const lead = Boolean(mine && can(mine, 'manage-members'));
  // The row and its sheet gain the self-change action together when a second lead is confirmed.
  const lastLead = Boolean(mine && answered && leavesNoLead(answered, mine, { role: 'member' }));
  const selected = lead && answered?.find(({ id }) => id === about);
  const eligible = selected && !(selected.id === member.id && lastLead);
  if (open && !eligible) {
    setOpen(false);
    setAbout(undefined);
  }

  const opener = useCallback(
    () =>
      about
        ? document.querySelector<HTMLButtonElement>(`[data-person-change="${CSS.escape(about)}"]`)
        : null,
    [about],
  );
  useEffect(() => {
    if (!open && about) (opener() ?? searchField.current)?.focus();
  }, [open, about, opener, searchField]);

  useEffect(() => {
    if (open || !about || !confirmed || !selected) return;
    const pressed = opener();
    const person = selected;
    setConfirmed(undefined);
    if ('status' in confirmed && confirmed.status === 'removed') {
      // The row leaves with the button that opened the sheet: the keyboard goes to the same
      // button of the row that takes its place, or to the search when there is none.
      if (pressed) keyboardToNeighbourOf(pressed);
      if (!pressed || document.activeElement === pressed) giveKeyboardTo(searchField.current);
    }
    // Where the keyboard was put: a removal taken back hands it to the row that returns, unless
    // the member has moved it since.
    const putOn = document.activeElement;
    const done = 'role' in confirmed ? words.changed.role : words.changed[confirmed.status];
    void change(person, confirmed, done).then((made) => {
      const removal = 'status' in confirmed && confirmed.status === 'removed';
      if (made === false && removal && document.activeElement === putOn) setReturning(person.id);
      // Somebody who gave up the lead role changes nobody now, and is no longer told who is
      // paused: the list is asked for anew, and the keyboard goes to the search.
      if (!made || person.id !== member.id) return;
      giveKeyboardTo(searchField.current);
    });
  }, [open, about, confirmed, selected, opener, change, member.id, searchField]);

  const found = people?.filter((person) => isFoundBy(typed, person));
  const teamsOf = teamsByMember(teams ?? []);
  return (
    <>
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...title} className="text-title sm:text-title-lg">
            {words.title}
          </h1>
          <p ref={description} className="text-body-sm wrap-anywhere text-ink-soft">
            {words.whatFor(chapter.name)}
          </p>
        </div>
        <Field
          ref={searchField}
          data-directory-fallback
          label={words.search}
          type="search"
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value);
          }}
        />
      </Card>
      <Card className="grid grid-cols-1 gap-16">
        {/* Said to a screen reader as the list changes under the search. */}
        <p role="status" className="sr-only">
          {found && words.found(found.length)}
        </p>
        {found && found.length > 0 && (
          <ul
            aria-label={words.listOf(chapter.name)}
            className="grid grid-cols-1 divide-y divide-line"
          >
            {found.map((person) => {
              const isMe = person.id === member.id;
              const onlyLead = isMe && lastLead;
              return (
                <Row
                  key={person.id}
                  person={person}
                  teams={teamsKnown(person.id) ? teamsOf(person.id) : undefined}
                  isMe={isMe}
                  onlyLead={onlyLead && lead}
                  takesKeyboard={returning === person.id}
                  onTookKeyboard={tookKeyboard}
                  onChange={
                    lead && !onlyLead
                      ? () => {
                          setAbout(person.id);
                          setOpen(true);
                        }
                      : undefined
                  }
                />
              );
            })}
          </ul>
        )}
        {found?.length === 0 && <EmptyState>{words.noMatch(typed.trim())}</EmptyState>}
      </Card>
      {eligible && (
        <ChangeSheet
          key={selected.id}
          person={selected}
          isMe={selected.id === member.id}
          chapter={chapter.name}
          open={open}
          onClose={(restoreFocus = true) => {
            if (!restoreFocus) setAbout(undefined);
            setOpen(false);
          }}
          canCorrectXp={Boolean(mine && can(mine, 'correct-xp', { member: selected.id }))}
          onCorrectXp={() => {
            // The sheet leaves with its page: the rest of a double click presses nothing there,
            // and the page's title takes the keyboard.
            restOfGestureGoesNowhere();
            void navigate({
              to: '/$chapter/people/$id/xp',
              params: { chapter: chapter.slug, id: selected.id },
              state: { pressed: true },
            });
          }}
          onConfirm={(asked) => {
            restOfGestureGoesNowhere();
            setReturning(undefined);
            setConfirmed(asked);
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
