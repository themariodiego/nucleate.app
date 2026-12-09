import { can, dayOf } from '@nucleate/shared';
import type { Perk, Perks } from '@nucleate/shared/perks';
import { Link, useNavigate } from '@tanstack/react-router';
import { useState, type ReactNode } from 'react';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { perkWords as words, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { KeyboardPlace } from '../ui/keyboard-place';
import { oncePerGesture } from '../ui/keyboard';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { Tag } from '../ui/tag';
import { inSentence } from '../ui/title-link';
import { VerifiedPanel } from '../ui/verified-panel';
import { useMemberRows } from '../use-member-rows';
import { said, useChange, type Loaded } from './perk-change';
import { Requests } from './perk-requests';
import { perksApi } from './perks-api';

const titleType = 'text-title sm:text-title-lg';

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
