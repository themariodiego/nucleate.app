import type { Rank } from '@nucleate/shared/rank';
import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { requiresAccessCheck, wasAnswered } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { perkWords, rankWords as words, text } from '../text';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { PillChoice } from '../ui/pill-choice';
import { inSentence } from '../ui/title-link';
import { useStaysInWindow } from '../ui/stays-in-window';
import { useToast } from '../ui/toast';
import { VerifiedPanel } from '../ui/verified-panel';
import { useMemberRows } from '../use-member-rows';
import { rankApi } from './rank-api';
import { SeasonPanel } from './rank-season';
import { RankWeeks, waitingRank, type Tab } from './rank-weeks';

const titleType = 'text-title sm:text-title-lg';
type Loaded = ReturnType<typeof useMemberRows<Rank>>;

/**
 * The member's own choice, on Rank or off it, under the chapter's setting, in a card of its own
 * under the board; where Rank is off there is nothing to choose, and the board's card says so. A
 * choice is saved as it is made: one is sent at a time, in the order made, and the last is what is
 * kept. One the server refused gives way to the choice it keeps, with the keyboard on that; one
 * that got no answer may have been saved all the same, so Rank is read again, and the keyboard
 * goes to what the server keeps. As an answer brings the board back above the choice or takes it
 * away, the choice stands where it stood in the window, under the pointer and the keyboard.
 */
function YourChoice({ rank, loaded }: { rank: Rank; loaded: Loaded }) {
  const { chapter, member } = useMe();
  const showToast = useToast();
  const [chosen, setChosen] = useState<boolean>();
  const latest = useRef(0);
  const sending = useRef(Promise.resolve());
  const group = useRef<HTMLDivElement>(null);
  const [reverted, setReverted] = useState(0);
  const { ref: card, steady } = useStaysInWindow<HTMLDivElement>();
  useLayoutEffect(() => {
    const radios = group.current;
    if (!reverted || !radios?.contains(document.activeElement)) return;
    radios.querySelector<HTMLInputElement>('input:checked')?.focus();
  }, [reverted, rank.listed]);
  if (rank.leaderboard === 'off') return null;
  const { guard } = loaded;

  function choose(takingPart: boolean) {
    const order = ++latest.current;
    setChosen(takingPart);
    sending.current = sending.current.then(async () => {
      if (order !== latest.current) return;
      // Sent only for the member Rank was verified for, and shown only while that still holds.
      const ticket = guard.ticket();
      try {
        if (!ticket) return;
        const data = await rankApi.choose(chapter.slug, member.id, takingPart);
        steady(() => {
          const shown = ticket.update({ memberId: data.memberId, data });
          if (shown) showToast({ message: takingPart ? words.joined : words.left });
          return shown;
        });
      } catch (error) {
        if (!ticket?.current()) return;
        if (requiresAccessCheck(error)) guard.deny(error);
        else if (wasAnswered(error)) showToast({ message: words.notSaved });
        else {
          showToast({ message: words.noAnswer });
          loaded.refreshThrough(steady);
        }
        setReverted((times) => times + 1);
      } finally {
        if (order === latest.current) setChosen(undefined);
      }
    });
  }
  return (
    <Card ref={card}>
      <div ref={group}>
        <PillChoice
          name="rank"
          label={words.choice}
          hint={words.choiceHint[rank.leaderboard]}
          value={(chosen ?? rank.listed) ? 'in' : 'out'}
          options={words.choices}
          onChange={(choice) => {
            choose(choice === 'in');
          }}
        />
      </div>
    </Card>
  );
}

/**
 * The way to the chapter's perks (story 8.5), in a quiet card of its own at the page's foot, which
 * comes with Rank's answer, so that nothing above it moves as it comes.
 */
function ToPerks() {
  const { chapter } = useMe();
  return (
    <Card>
      <Link
        to="/$chapter/perks"
        params={{ chapter: chapter.slug }}
        state={{ pressed: true }}
        className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
      >
        {perkWords.fromRank}
      </Link>
    </Card>
  );
}

/**
 * `/<chapter>/rank`: Rank, the week's board (story 8.2). The board first: its rule in one
 * sentence, this week's board, last week's and the season's (story 8.4); then, in a quieter card
 * under it, the member's own choice, and the way to the chapter's perks. Who is listed and what
 * each is told is the server's: a member who is not listed is told their own XP alone. While Rank
 * is asked for, the board's card is drawn down to the member's own figures, the same in every
 * state of the setting: all that differs comes under them. Rank opens on its season where a lead's
 * page for one led back to it.
 *
 * Leaving the window covers Rank until the member is known again, as every member's screen is
 * covered (`useTabMember`); what Rank shows is kept off the page meanwhile (`VerifiedPanel`), so
 * that the board chosen, the season chosen, an open sheet and the keyboard are where they were.
 */
export function RankScreen({ onSeason }: { onSeason: boolean }) {
  const { chapter, member } = useMe();
  const heading = useTitleTakesKeyboard();
  const loaded = useMemberRows(chapter.slug, member.id, rankApi.read);
  const rank = loaded.state === 'ready' ? loaded.data : undefined;
  const [tab, setTab] = useState<Tab>(onSeason ? 'season' : 'thisWeek');
  const panel = { ticket: loaded.guard.ticket, data: rank };
  return (
    <>
      <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...heading} className={titleType}>
            {text.places.rank.name}
          </h1>
          <p className="text-body-sm text-ink-soft">{words.rules}</p>
        </div>
        {/* The cover is the card's last child, as the board is, so that it reaches as far. */}
        <VerifiedPanel key={member.id} {...panel} keepsSheets fallback={null}>
          {(rank) => (
            <RankWeeks
              rank={rank}
              chapter={chapter.slug}
              chapterName={chapter.name}
              tab={tab}
              onTab={setTab}
              onSeason={onSeason}
              season={<SeasonPanel rank={rank} loaded={loaded} />}
            />
          )}
        </VerifiedPanel>
        {loaded.state === 'loading' && (
          <>
            <span className="sr-only">{text.load.waiting}</span>
            {waitingRank(tab === 'season')}
          </>
        )}
        {loaded.state === 'refused' && <NotLoaded says={words.failed} retry={loaded.retry} />}
      </Card>
      <VerifiedPanel key={member.id} {...panel} fallback={null}>
        {(rank) => (
          <>
            <YourChoice rank={rank} loaded={loaded} />
            <ToPerks />
          </>
        )}
      </VerifiedPanel>
    </>
  );
}
