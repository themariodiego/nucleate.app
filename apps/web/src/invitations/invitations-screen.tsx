import { can, type Me, type PendingInvitations } from '@nucleate/shared';
import { useId, useRef, useState, type ReactNode } from 'react';
import { api, refusalOf, useAnswer } from '../api';
import { Bar, ChapterScreen, Notice } from '../home-screen';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Centred } from '../ui/centred';
import { EmptyState } from '../ui/empty-state';
import { keyboardToNeighbourOf } from '../ui/keyboard';
import { Logo } from '../ui/logo';
import { useToast } from '../ui/toast';
import { InviteForm } from './invite-form';

type Pending = PendingInvitations['invitations'];
const words = text.invitations;

/**
 * A screen that grows as it is used: the logo, and its cards under it from the top of the window,
 * in the column of a form. Nothing above a card moves when a list in it gets longer.
 */
function Page({ busy = false, children }: { busy?: boolean; children: ReactNode }) {
  return (
    <main
      aria-busy={busy || undefined}
      className="flex min-h-dvh flex-col items-center gap-16 px-16 pb-96"
    >
      <Logo />
      <div className="grid w-full max-w-form grid-cols-1 gap-16">{children}</div>
    </main>
  );
}

/** The screen's first card: its title, one line that `says` what it is for, and what follows them. */
function TitleCard({ says, children }: { says: ReactNode; children?: ReactNode }) {
  return (
    <Card className="grid grid-cols-1 gap-24">
      <div className="grid gap-8">
        <h1 className="text-title sm:text-title-lg">{words.title}</h1>
        <p className="text-body-sm text-ink-soft">{says}</p>
      </div>
      {children}
    </Card>
  );
}

/** One person who is invited and has not joined: who, as what, for how long, and the two things a lead can do. */
function Row({
  invited: { email, role, daysLeft },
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
      </div>
      <div className="flex flex-wrap gap-8">
        <Button
          variant="secondary"
          dense
          aria-label={words.sendAgainTo(email)}
          onClick={onSendAgain}
        >
          {words.sendAgain}
        </Button>
        <Button
          variant="quiet"
          dense
          aria-label={words.cancelFor(email)}
          onClick={(event) => {
            onCancel(event.currentTarget);
          }}
        >
          {words.cancel}
        </Button>
      </div>
    </li>
  );
}

/** What a member or a coordinator finds at the page's address: whose page it is, and the way back. */
function ForLeads({ chapter: { slug, name } }: { chapter: Me['chapter'] }) {
  const toHome = () => {
    location.assign(`/${slug}/home`);
  };
  return (
    <Centred>
      <Notice title={words.forLeads} action={<Button onClick={toHome}>{words.toHome}</Button>}>
        <p className="text-body-sm text-ink-soft">{words.onlyLeads(name)}</p>
      </Notice>
    </Centred>
  );
}

/**
 * The chapter's invitations, for a lead: the form that invites, and under it who is invited and
 * has not joined. Sending one again and cancelling one show at once; if the server then refuses,
 * that change is undone and a toast says so.
 */
function Invitations({ chapter }: { chapter: Me['chapter'] }) {
  const loaded = useAnswer(() => api.invitations(chapter.slug));
  // The list as it was last changed on this screen, which is newer than what was loaded.
  const [changed, setChanged] = useState<Pending>();
  const showToast = useToast();
  const [headingId, heading] = [useId(), useRef<HTMLHeadingElement>(null)];
  const list = changed ?? (loaded.state === 'ready' ? loaded.data : undefined);

  const reload = () => {
    void api.invitations(chapter.slug).then(setChanged, () => undefined);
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
  ) => {
    const onTheList = (step?: (now: Pending) => Pending) => {
      setChanged((now) => step?.(now ?? list ?? []) ?? now);
    };
    onTheList(make);
    asked.current.underWay += 1;
    answer
      .then(
        () => {
          showToast({ message: done });
        },
        (error: unknown) => {
          onTheList(undo);
          asked.current.refused = true;
          showToast({ message: refusalOf(error) === 'not-found' ? words.gone : words.notChanged });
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
    const again = api.resendInvitation(chapter.slug, id);
    change([withDays(14), withDays(daysLeft)], again, words.sentAgain);
  };
  const cancel = (row: Pending[number], pressed: HTMLElement) => {
    // The button that was pressed goes with its row. The keyboard goes to the row that takes its
    // place, without moving the window, and to the list's heading only when no row is left.
    if (!keyboardToNeighbourOf(pressed)) heading.current?.focus();
    const at = list?.indexOf(row) ?? 0;
    const without = (now: Pending) => now.filter((invited) => invited.id !== row.id);
    // Back where it stood, as near as the list now allows, and once: a list that was asked for
    // anew meanwhile may hold the row already.
    const withIt = (now: Pending) => {
      const rest = without(now);
      return [...rest.slice(0, at), row, ...rest.slice(at)];
    };
    change([without, withIt], api.cancelInvitation(chapter.slug, row.id), words.cancelled);
  };

  // The server has the last word on who may: its refusal is the same page as the screen's own.
  if (loaded.state === 'refused' && loaded.refusal === 'not-allowed') {
    return <ForLeads chapter={chapter} />;
  }
  return (
    <Page>
      <TitleCard says={words.whatFor(chapter.name)}>
        <InviteForm chapter={chapter.slug} onInvited={setChanged} onUnsure={reload} />
      </TitleCard>
      <section aria-labelledby={headingId} aria-busy={loaded.state === 'loading' || undefined}>
        <Card className="grid grid-cols-1 gap-16">
          <h2 id={headingId} ref={heading} tabIndex={-1} className="text-title-sm">
            {words.pending}
          </h2>
          {list?.length === 0 && <EmptyState>{words.nobodyWaiting}</EmptyState>}
          {list && list.length > 0 && (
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
          {!list && loaded.state === 'refused' && (
            <>
              <p className="text-body-sm text-ink-soft">{words.notLoaded}</p>
              <Button variant="secondary" onClick={loaded.retry}>
                {text.load.retry}
              </Button>
            </>
          )}
          {!list && loaded.state === 'loading' && (
            // A row in grey: an address, a line under it, and its two buttons.
            <div aria-hidden className="grid gap-8">
              <p>
                <Bar>{words.emails}</Bar>
              </p>
              <p className="text-body-sm">
                <Bar>{words.pending}</Bar>
              </p>
              <div className="h-control-dense rounded-control bg-line" />
            </div>
          )}
        </Card>
      </section>
      <Button
        variant="quiet"
        onClick={() => {
          location.assign(`/${chapter.slug}/home`);
        }}
      >
        {words.toHome}
      </Button>
    </Page>
  );
}

/**
 * A chapter's invitations page, `/<chapter>/invitations`. It is a lead's: a member or a
 * coordinator who comes to its address is told so in plain words, and the server refuses them
 * whatever a screen shows. The one permissions function says who may. Where no email can be sent,
 * the page says that and offers nothing that would need one.
 */
export function InvitationsScreen({ chapter }: { chapter: string }) {
  const waiting = (
    <Page busy>
      <div aria-hidden>
        <TitleCard says={<Bar>{words.whatFor('')}</Bar>} />
      </div>
    </Page>
  );
  const toHome = () => {
    location.assign(`/${chapter}/home`);
  };
  return (
    <ChapterScreen chapter={chapter} waiting={waiting}>
      {(me) => {
        if (!can(me.member, 'invite')) return <ForLeads chapter={me.chapter} />;
        if (__SIGN_IN_LINKS__) return <Invitations chapter={me.chapter} />;
        // One card with its way back inside it, like the page for leads: there is nothing to do here.
        return (
          <Centred>
            <Notice title={words.title} action={<Button onClick={toHome}>{words.toHome}</Button>}>
              <p className="text-body-sm text-ink-soft">{words.notSwitchedOn}</p>
            </Notice>
          </Centred>
        );
      }}
    </ChapterScreen>
  );
}
