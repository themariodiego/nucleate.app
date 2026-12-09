import { can, dayOf } from '@nucleate/shared';
import type { Perk, PerkRequest, Perks } from '@nucleate/shared/perks';
import { Link, useNavigate } from '@tanstack/react-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { photoAt, requiresAccessCheck, wasAnswered } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { perkWords as words, text } from '../text';
import { AskSheet } from '../ui/ask-sheet';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { KeyboardPlace } from '../ui/keyboard-place';
import { oncePerGesture } from '../ui/keyboard';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { Tag } from '../ui/tag';
import { inSentence } from '../ui/title-link';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useMemberRows } from '../use-member-rows';
import { perksApi } from './perks-api';

type Loaded = ReturnType<typeof useMemberRows<Perks>>;
const titleType = 'text-title sm:text-title-lg';

/** A sentence a control gives way to, which can be given the keyboard (`KeyboardPlace`). */
const said = (words: string) => (
  <p tabIndex={-1} className="text-body-sm text-ink-soft">
    {words}
  </p>
);

/**
 * Sends one change of the page for the member it was verified for, and shows the answer only
 * while that still holds. Refused because they no longer qualify, or with no answer, the page is
 * read again, since the server may have taken it all the same.
 */
function useChange(loaded: Loaded) {
  const showToast = useToast();
  return async (send: () => Promise<Perks>, done: string) => {
    const ticket = loaded.guard.ticket();
    try {
      if (!ticket) return;
      const data = await send();
      if (ticket.update({ memberId: data.memberId, data })) showToast({ message: done });
    } catch (error) {
      if (!ticket?.current()) return;
      if (requiresAccessCheck(error)) {
        loaded.guard.deny(error);
        return;
      }
      const refused = (await perksApi.refused(error)) === 'not-qualified';
      const answered = !refused && wasAnswered(error);
      showToast({
        message: refused ? words.notQualified : answered ? words.notSaved : words.noAnswer,
      });
      if (!answered) loaded.refresh();
    }
  };
}

/** How to qualify for a perk, in one line that never breaks inside itself. */
const ruleOf = ({ rule }: Perk) =>
  rule.by === 'role' ? words.rule.role(rule.role) : words.rule.xp(rule.xp);

/**
 * Where the member stands with a perk: their request and who confirmed it, Ask for it where they
 * qualify now, or what they lack, in their own figures. Asked, the button gives way to the sentence
 * that says so, which takes the keyboard.
 */
function Standing({ perk, perks, loaded }: { perk: Perk; perks: Perks; loaded: Loaded }) {
  const { chapter, member } = useMe();
  const change = useChange(loaded);
  const [asking, setAsking] = useState(false);
  const day = (at: string) => dayOf(new Date(at), perks.timeZone);
  const { mine, rule } = perk;
  if (mine)
    return said(
      mine.confirmed
        ? words.confirmedBy(mine.confirmed.by.name, day(mine.confirmed.at))
        : words.asked(day(mine.at)),
    );
  if (perk.qualifies) {
    const ask = async () => {
      setAsking(true);
      await change(() => perksApi.ask(chapter.slug, member.id, perk.id), words.askedToast);
      setAsking(false);
    };
    return (
      <div className="flex flex-wrap items-center gap-x-16 gap-y-8">
        <p className="text-body-sm">{words.qualify}</p>
        <Button variant="secondary" dense loading={asking} {...oncePerGesture(() => void ask())}>
          {words.ask}
        </Button>
      </div>
    );
  }
  if (rule.by === 'role') return said(words.forRole(rule.role));
  return said(perks.season ? words.short(perks.season.xp, rule.xp) : words.noSeason);
}

/** One perk: its name, what it is, how to qualify, and where the member stands with it. */
function PerkItem({ perk, perks, loaded }: { perk: Perk; perks: Perks; loaded: Loaded }) {
  return (
    <li className="grid grid-cols-1 gap-12 py-16 first:pt-0 last:pb-0">
      <div className="grid grid-cols-1 gap-8">
        <h2 className="text-title-sm wrap-anywhere">{perk.name}</h2>
        <p className="text-body-sm leading-reading wrap-anywhere">{perk.what}</p>
        <div>
          <Tag>{ruleOf(perk)}</Tag>
        </div>
      </div>
      <KeyboardPlace>
        <Standing perk={perk} perks={perks} loaded={loaded} />
      </KeyboardPlace>
    </li>
  );
}

/**
 * A lead's confirmation of one request, asked first, since it cannot be undone. Confirmed, the
 * button gives way to the sentence that says so, which takes the keyboard. Open as the page is
 * covered, the sheet is open again when it is back, on Cancel (`VerifiedPanel`); whichever way it
 * closes then, the keyboard comes back to Confirm, where it was not put elsewhere meanwhile.
 */
function Confirm({ request, loaded }: { request: PerkRequest; loaded: Loaded }) {
  const { chapter, member } = useMe();
  const change = useChange(loaded);
  const [open, setOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(open);
  useEffect(() => {
    const closed = wasOpen.current && !open;
    wasOpen.current = open;
    const at = document.activeElement;
    if (closed && (at === document.body || at?.closest('dialog:not([open])')))
      button.current?.focus();
  }, [open]);
  const confirm = async () => {
    setOpen(false);
    setSending(true);
    await change(() => perksApi.confirm(chapter.slug, member.id, request.id), words.confirmed);
    setSending(false);
  };
  return (
    <>
      <Button
        ref={button}
        variant="secondary"
        dense
        loading={sending}
        onClick={() => {
          setOpen(true);
        }}
      >
        {words.confirm}
      </Button>
      <AskSheet
        open={open}
        asked={words.confirmAsk(request.perk, request.member.name)}
        onCancel={() => {
          setOpen(false);
        }}
        onConfirm={() => void confirm()}
      />
    </>
  );
}

/** One request: who asked for what and when, and Confirm, or who confirmed it and when. */
function RequestItem({
  request,
  perks,
  loaded,
}: {
  request: PerkRequest;
  perks: Perks;
  loaded: Loaded;
}) {
  const { chapter, member } = useMe();
  const day = (at: string) => dayOf(new Date(at), perks.timeZone);
  const { confirmed } = request;
  return (
    <li className="flex items-start gap-12 py-12 first:pt-0 last:pb-0">
      <Avatar
        size="small"
        name={request.member.name}
        src={photoAt(chapter.slug, request.member.photo)}
        alt=""
      />
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-8">
        <div className="grid grid-cols-1 gap-4">
          <p className="text-body-sm wrap-anywhere">
            {words.askedFor(request.member.name, request.perk)}
          </p>
          <p className="text-body-sm text-ink-soft">{words.askedOn(day(request.at))}</p>
        </div>
        <KeyboardPlace>
          {confirmed ? (
            said(
              confirmed.by.id === member.id
                ? words.youConfirmed(day(confirmed.at))
                : words.confirmedBy(confirmed.by.name, day(confirmed.at)),
            )
          ) : (
            <div className="grid justify-items-start">
              <Confirm request={request} loaded={loaded} />
            </div>
          )}
        </KeyboardPlace>
      </div>
    </li>
  );
}

/** The requests a lead may confirm, newest first, in a card of their own under the perks. */
function Requests({ perks, loaded }: { perks: Perks; loaded: Loaded }) {
  return (
    <Card className="grid grid-cols-1 gap-16">
      <h2 className="text-title-sm">{words.requests}</h2>
      {perks.requests.length === 0 ? (
        <p className="text-body-sm text-ink-soft">{words.noRequests}</p>
      ) : (
        <ul aria-label={words.requests} className="grid grid-cols-1 divide-y divide-line">
          {perks.requests.map((request) => (
            <RequestItem key={request.id} request={request} perks={perks} loaded={loaded} />
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The way back to Rank, which leads here: a target of 44 pixels, in a line of its own. */
function BackToRank() {
  const { chapter } = useMe();
  return (
    <Link
      to="/$chapter/$place"
      params={{ chapter: chapter.slug, place: 'rank' }}
      state={{ pressed: true }}
      className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
    >
      {words.back}
    </Link>
  );
}

/** A lead's way to the page that lists a perk: its title takes the keyboard. */
function ListAPerk() {
  const { chapter } = useMe();
  const navigate = useNavigate();
  return (
    <div className="grid justify-items-start">
      <Button
        variant="secondary"
        onClick={() =>
          void navigate({
            to: '/$chapter/perks/new',
            params: { chapter: chapter.slug },
            state: { pressed: true },
          })
        }
      >
        {words.listPerk}
      </Button>
    </div>
  );
}

/** A perk while the page is asked for: its own shape, in grey. */
const waiting: ReactNode = (
  <div aria-hidden className="grid grid-cols-1 gap-8">
    {waitingLine(words.none, 'text-title-sm')}
    {waitingLine(words.rules)}
    <span className="sr-only">{text.load.waiting}</span>
  </div>
);

/**
 * `/<chapter>/perks`: the chapter's perks (story 8.5), which Rank leads to. Each with what it is,
 * how to qualify and where the member stands with it; for a lead, List a perk under the page's
 * rule, and in a card under the perks the requests they may confirm. What the member is told is
 * the server's: a member is told their own requests and XP alone. Leaving the window covers the
 * page until the member is known again, as every member's screen is (`VerifiedPanel`).
 */
export function PerksScreen() {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const loaded = useMemberRows(chapter.slug, member.id, perksApi.read);
  const perks = loaded.state === 'ready' ? loaded.data : undefined;
  const panel = { ticket: loaded.guard.ticket, data: perks };
  const leads = can(member, 'offer-perks');
  return (
    <>
      <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-8">
        <BackToRank />
        <div className="grid grid-cols-1 gap-24">
          <div className="grid grid-cols-1 gap-8">
            <h1 {...heading} className={titleType}>
              {words.title}
            </h1>
            <p className="text-body-sm text-ink-soft">{words.rules}</p>
          </div>
          {leads && <ListAPerk />}
          <VerifiedPanel key={member.id} {...panel} fallback={null}>
            {(perks) =>
              perks.perks.length === 0 ? (
                <EmptyState>{words.none}</EmptyState>
              ) : (
                <ul aria-label={words.list} className="grid grid-cols-1 divide-y divide-line">
                  {perks.perks.map((perk) => (
                    <PerkItem key={perk.id} perk={perk} perks={perks} loaded={loaded} />
                  ))}
                </ul>
              )
            }
          </VerifiedPanel>
          {loaded.state === 'loading' && waiting}
          {loaded.state === 'refused' && <NotLoaded says={words.failed} retry={loaded.retry} />}
        </div>
      </Card>
      {leads && (
        <VerifiedPanel key={member.id} {...panel} keepsSheets fallback={null}>
          {(perks) => <Requests perks={perks} loaded={loaded} />}
        </VerifiedPanel>
      )}
    </>
  );
}
