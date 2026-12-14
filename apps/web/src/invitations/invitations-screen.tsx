import { can, type Me, type PendingInvitations } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useRecipient } from '../notifications/use-recipient';
import { denyRecipient, recipientDenied } from '../notifications/recipient-check';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { VerifiedPanel, useVerifiedTickets } from '../ui/verified-panel';
import { api, memberChanged, refusalOf, requiresAccessCheck } from '../api';
import { ClosedHere, NoEmailHere } from '../demo-door/demo-link';
import { Notice } from '../home-screen';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { NotForYourRole } from '../shell/places';
import { importWords, invitationWords, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { keyboardIsOnPage, keyboardToNeighbourOf, oncePerGesture } from '../ui/keyboard';
import { inSentence } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { InviteForm } from './invite-form';

type Pending = PendingInvitations['invitations'];
const words = invitationWords;

/** The screen's first card: its title, one line that `says` what it is for, and what follows them. */
function TitleCard({ says, children }: { says?: ReactNode; children?: ReactNode }) {
  const title = useTitleTakesKeyboard();
  return (
    <Card className="grid grid-cols-1 gap-24">
      <div className="grid gap-8">
        <h1 {...title} className="text-title sm:text-title-lg">
          {words.title}
        </h1>
        {says && <p className="text-body-sm text-ink-soft">{says}</p>}
      </div>
      {children}
    </Card>
  );
}

/** One person who is invited and has not joined: who, as what, for how long, and the two things a lead can do. */
function Row({
  invited: { id, email, role, daysLeft },
  onSendAgain,
  onCancel,
}: {
  invited: Pending[number];
  onSendAgain: () => void;
  /** Handed the button that was pressed, which leaves the list with its row. */
  onCancel: (pressed: HTMLElement) => void;
}) {
  return (
    <li className="grid grid-cols-1 gap-8 py-16 first:pt-0 last:pb-0">
      <div className="grid grid-cols-1 gap-4">
        <span className="break-words">{email}</span>
        <span className="text-body-sm text-ink-soft">
          {text.roleName[role]} ·{' '}
          {daysLeft > 0 ? (
            words.daysLeft(daysLeft)
          ) : (
            <span className="text-ink">{words.expired}</span>
          )}
        </span>
        <span className="text-body-sm wrap-anywhere text-ink-soft">
          {text.people.registration(id)}
        </span>
      </div>
      <div className="flex flex-wrap gap-8">
        <Button
          variant="secondary"
          dense
          data-resend={id}
          aria-label={words.sendAgainTo(email)}
          onClick={onSendAgain}
        >
          {words.sendAgain}
        </Button>
        <Button
          variant="quiet"
          dense
          aria-label={words.cancelFor(email)}
          {...oncePerGesture(onCancel)}
        >
          {words.cancel}
        </Button>
      </div>
    </li>
  );
}

/**
 * The chapter's invitations, for a lead: the form that invites, and under it who is invited and
 * has not joined. Sending one again and cancelling one show at once; if the server then refuses,
 * that change is undone and a toast says so.
 */
function Invitations({
  chapter,
  pending,
  reload,
  check,
}: {
  chapter: Me['chapter'];
  pending: Pending;
  reload: () => void;
  check: () => void;
}) {
  const { member } = useMe();
  const [base, setBase] = useState(pending);
  // The list as it was last changed on this screen, which is newer than what was loaded.
  const [changed, setChanged] = useState<Pending>();
  const showToast = useToast();
  const [headingId, heading] = [useId(), useRef<HTMLHeadingElement>(null)];
  if (base !== pending) {
    setBase(pending);
    setChanged(undefined);
  }
  const list = changed ?? pending;
  // How often the preview has refused to make a link, because this browser has not typed its demo
  // door's code: the first card says so, each time anew. Never in a production build.
  const [closed, setClosed] = useState(0);
  const lostRow = useRef<{ id: string; index: number }>(undefined);
  useLayoutEffect(() => {
    const saved = lostRow.current;
    if (!saved) return;
    lostRow.current = undefined;
    if (pending.some((row) => row.id === saved.id) || !keyboardIsOnPage()) return;
    const actions = heading.current
      ?.closest('section')
      ?.querySelectorAll<HTMLElement>('[data-resend]');
    (actions?.[Math.min(saved.index, actions.length - 1)] ?? heading.current)?.focus();
  }, [pending]);
  const getTicket = useVerifiedTickets();
  // The form's error callback belongs to the verified render from which it sent.
  const formTicket = getTicket();
  /**
   * Takes a 401 to inviting or sending again, in a build that has the demo page. Two things
   * answer so there: the session has ended, as everybody's does at each deploy of the preview,
   * or this browser has not typed the door's code. Who is signed in tells them apart. Nobody: the
   * way in, as for any screen of a chapter (chapter-shell.tsx). Somebody: it was the door.
   */
  const closedToThisBrowser = (error: unknown, ticket: ReturnType<typeof getTicket>) => {
    if (!__LOCAL_OR_PREVIEW__ || refusalOf(error) !== 'signed-out') return false;
    api.session().then(
      () => {
        void ticket?.resume(() => {
          setClosed((times) => times + 1);
        });
      },
      (unanswered: unknown) => {
        if (refusalOf(unanswered) === 'signed-out') location.replace('/');
        else showToast({ message: words.notChanged });
      },
    );
    return true;
  };

  // A write may establish a lost role or session. A 404 might instead mean this invitation
  // was opened. In either case, cover until a new member-bound lead read answers.
  const coverRefusal = (error: unknown, ticket: ReturnType<typeof getTicket>) => {
    if (!requiresAccessCheck(error)) return false;
    if (ticket?.current() && memberChanged(error)) denyRecipient(chapter.slug, member.id, error);
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.dataset.resend)
      lostRow.current = {
        id: focused.dataset.resend,
        index: list.findIndex((row) => row.id === focused.dataset.resend),
      };
    check();
    return true;
  };

  // Changes the server has not answered yet, and whether one of them was refused.
  const asked = useRef({ underWay: 0, refused: false });
  /**
   * Shows a change at once and asks the server for it. Refused, that one change is undone on the
   * list as it stands then, whatever else has changed meanwhile, and a toast says so. Once every
   * change is answered the list is asked for anew: an invitation the server no longer finds was
   * opened or cancelled a moment ago, and leaves the list with that answer.
   */
  const change = (
    [make, undo]: ((now: Pending) => Pending)[],
    answer: Promise<void>,
    done: string,
    saysWhy: typeof closedToThisBrowser = () => false,
  ) => {
    const onTheList = (step?: (now: Pending) => Pending) => {
      setChanged((now) => step?.(now ?? list) ?? now);
    };
    const ticket = getTicket();
    onTheList(make);
    asked.current.underWay += 1;
    answer
      .then(
        () => {
          showToast({ message: done });
        },
        (error: unknown) => {
          onTheList(undo);
          // An immediate read can still include another invitation whose cancellation is in flight.
          if (!coverRefusal(error, ticket) || asked.current.underWay > 1)
            asked.current.refused = true;
          if (saysWhy(error, ticket)) return;
          const refusal = refusalOf(error);
          showToast({
            message:
              refusal === 'not-found'
                ? words.gone
                : refusal === 'too-many-requests'
                  ? words.tooManyRequests
                  : words.notChanged,
          });
        },
      )
      .finally(() => {
        asked.current.underWay -= 1;
        if (asked.current.underWay > 0 || !asked.current.refused) return;
        asked.current.refused = false;
        reload();
      });
  };
  const sendAgain = ({ id, daysLeft }: Pending[number]) => {
    const withDays = (days: number) => (now: Pending) =>
      now.map((invited) => (invited.id === id ? { ...invited, daysLeft: days } : invited));
    // Sent, so the door is open by now: what said it was shut goes.
    const again = api.resendInvitation(chapter.slug, id, member.id).then(() => {
      setClosed(0);
    });
    change([withDays(14), withDays(daysLeft)], again, words.sentAgain, closedToThisBrowser);
  };
  const cancel = (row: Pending[number], pressed: HTMLElement) => {
    // The button that was pressed goes with its row. The keyboard goes to the row that takes its
    // place, without moving the window, and to the list's heading only when no row is left.
    if (!keyboardToNeighbourOf(pressed)) heading.current?.focus();
    const at = list.indexOf(row);
    const without = (now: Pending) => now.filter((invited) => invited.id !== row.id);
    // Back where it stood, as near as the list now allows, and once: a list that was asked for
    // anew meanwhile may hold the row already.
    const withIt = (now: Pending) => {
      const rest = without(now);
      return [...rest.slice(0, at), row, ...rest.slice(at)];
    };
    change(
      [without, withIt],
      api.cancelInvitation(chapter.slug, row.id, member.id),
      words.cancelled,
    );
  };

  return (
    <>
      <TitleCard says={words.whatFor(chapter.name)}>
        {__LOCAL_OR_PREVIEW__ && closed > 0 && <ClosedHere times={closed} />}
        <InviteForm
          chapter={chapter.slug}
          onInvited={(pending) => {
            setChanged(pending);
            setClosed(0);
          }}
          onUnsure={reload}
          saysWhy={(error) => {
            if (refusalOf(error) === 'too-many-requests') {
              showToast({ message: words.tooManyRequests });
              return true;
            }
            const covered = coverRefusal(error, formTicket);
            if (closedToThisBrowser(error, formTicket)) return true;
            if (covered) showToast({ message: words.notSent });
            return covered;
          }}
        />
      </TitleCard>
      <Card className="grid grid-cols-1 justify-items-start gap-8">
        <p className="w-fit max-w-form text-body-sm text-ink-soft">
          {importWords.invitationsCardWhatFor}
        </p>
        <Link
          to="/$chapter/settings/import"
          params={{ chapter: chapter.slug }}
          state={{ pressed: 'ifUnclaimed' }}
          className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
        >
          {importWords.invitationsLink}
        </Link>
      </Card>
      <section aria-labelledby={headingId}>
        <Card className="grid grid-cols-1 gap-16">
          <h2 id={headingId} ref={heading} tabIndex={-1} className="text-title-sm">
            {words.pending}
          </h2>
          {/* Where no email is sent, the demo inbox has it: said with the invitations that were
              sent, where it is in view after a send, and not between the title and the form,
              whose button it would push off a small phone. Not in a production build. */}
          {__LOCAL_OR_PREVIEW__ && <NoEmailHere of="invitation" />}
          {list.length === 0 && <EmptyState>{words.nobodyWaiting}</EmptyState>}
          {list.length > 0 && (
            <ul className="grid grid-cols-1 divide-y divide-line">
              {list.map((invited) => (
                <Row
                  key={invited.id}
                  invited={invited}
                  onSendAgain={() => {
                    sendAgain(invited);
                  }}
                  onCancel={(pressed) => {
                    cancel(invited, pressed);
                  }}
                />
              ))}
            </ul>
          )}
        </Card>
      </section>
    </>
  );
}

const readInvitations = async (chapter: string, memberId: string) => ({
  memberId,
  data: await api.invitations(chapter, memberId),
});

function LeadInvitations({ me }: { me: Me }) {
  const { state, guard, refresh } = useRecipient(
    me.chapter.slug,
    me.member.id,
    readInvitations,
    undefined,
    { keepVerifiedWhenOffline: true },
  );
  const recovery =
    state.kind === 'changed' ? (
      <MemberChanged />
    ) : state.kind === 'refused' ? (
      refusalOf(state.error) === 'not-allowed' ? (
        <NotForYourRole action="invite" saidByTheServer />
      ) : recipientDenied(state.error) ? (
        <MemberChanged error={state.error} />
      ) : (
        <NotLoaded says={words.notLoaded} retry={guard.check} announce />
      )
    ) : null;
  const fallback =
    state.kind === 'refused' && refusalOf(state.error) === 'not-allowed' ? (
      recovery
    ) : (
      <TitleCard>{recovery ?? <p role="status">{text.load.waiting}</p>}</TitleCard>
    );
  return (
    <VerifiedPanel
      recovery={state.kind === 'changed' || state.kind === 'refused'}
      ticket={guard.ticket}
      data={state.kind === 'ready' ? state.data : undefined}
      fallback={fallback}
    >
      {(pending) => (
        <Invitations chapter={me.chapter} pending={pending} reload={refresh} check={guard.check} />
      )}
    </VerifiedPanel>
  );
}

/**
 * A chapter's invitations page, `/<chapter>/invitations`. It is a lead's: a member or a
 * coordinator who comes to its address is told so in plain words, and the server refuses them
 * whatever a screen shows. The one permissions function says who may. Where no email can be sent,
 * the page says that and offers nothing that would need one.
 */
export function InvitationsScreen() {
  const me = useMe();
  if (!can(me.member, 'invite')) return <NotForYourRole action="invite" />;
  if (__SIGN_IN_LINKS__) return <LeadInvitations key={me.member.id} me={me} />;
  // One card, and the rail beside it: there is nothing to do here.
  return (
    <Card>
      <Notice title={words.title}>
        <p className="text-body-sm text-ink-soft">{words.notSwitchedOn}</p>
      </Notice>
    </Card>
  );
}
