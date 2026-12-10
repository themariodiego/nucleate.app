import { addDays } from '@nucleate/shared';
import type { Board, Rank, RankRow } from '@nucleate/shared/rank';
import { useId, useLayoutEffect, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { photoAt } from '../api';
import { weekDates } from '../focus/week-dates';
import { rankWords as words, text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { EmptyState } from '../ui/empty-state';
import { Segmented, tabId } from '../ui/segmented';
import { waitingLine } from '../ui/skeleton';
import { Stat } from '../ui/stat';

/** What a board counts: this week, last week, a season that runs or is to begin, or one that ended. */
export type Period = keyof typeof words.periods;
/** Which of Rank's boards is shown. */
export type Tab = keyof typeof words.tab;
const tabs = (['thisWeek', 'lastWeek', 'season'] as const).map((id) => ({
  id,
  name: words.tab[id],
}));

/**
 * One member on a board: their place, the top three's in the chapter's accent, their photo, and
 * their name over their XP, each on one line whatever its length, so that every row is one height:
 * a name longer than the row is cut there. The asker's own row says so in a word, on the accent's
 * tint, which fills the row from one end of the list's lines to the other.
 */
export function PlaceRow({
  row,
  mine,
  photo,
}: {
  row: RankRow;
  mine: boolean;
  photo: string | undefined;
}) {
  const { place, member, xp } = row;
  const podium = place <= 3 ? 'rounded-control bg-accent text-ink' : '';
  return (
    <li
      className={`flex items-center gap-12 px-12 py-8 text-body-sm ${mine ? 'rounded-field bg-accent-tint' : ''}`}
    >
      <span className={`w-48 shrink-0 py-4 text-center tabular-nums ${podium}`}>
        {words.place(place)}
      </span>
      <Avatar size="small" name={member.name} src={photo} alt="" />
      <span className="grid min-w-0 flex-1 grid-cols-1">
        <span className="truncate">{member.name}</span>
        <span className="text-ink-soft tabular-nums">{words.rowXp(text.xp(xp), mine)}</span>
      </span>
    </li>
  );
}

/**
 * The top of a board, and below a quiet gap, under its own small heading, the asker with their
 * neighbours. Nobody with a place is the empty state, with the way to the work that takes one
 * while there is still time to earn it; a season that has not begun says the day it fills from
 * (`from`, as said), and offers no way to work for it yet, since nothing done before counts.
 * Where the card has a move of its own under the board, a lead's End season, it is the one button
 * (`offersTask` false), at the card's left.
 */
export function Rows({
  board,
  period,
  me,
  chapter,
  from,
  offersTask = true,
}: {
  board: Board;
  period: Period;
  me: string;
  chapter: string;
  from?: string | undefined;
  offersTask?: boolean;
}) {
  const navigate = useNavigate();
  const aroundId = useId();
  const said = words.periods[period];
  if (board.top.length === 0) {
    // Board's title takes the keyboard, as it does for every way into a place from the page.
    const toBoard = () =>
      void navigate({
        to: '/$chapter/$place',
        params: { chapter, place: 'board' },
        state: { pressed: true },
      });
    const open = offersTask && !from && (period === 'thisWeek' || period === 'season');
    return (
      <EmptyState
        action={
          open && (
            <Button variant="secondary" onClick={toBoard}>
              {words.findTask}
            </Button>
          )
        }
      >
        {from ? words.fillsFrom(from) : said.nobody}
      </EmptyState>
    );
  }
  const list = (
    rows: RankRow[],
    named: { 'aria-label': string } | { 'aria-labelledby': string },
  ) => (
    <ul {...named} className="-mx-12 grid grid-cols-1 divide-y divide-line">
      {rows.map((row) => (
        <PlaceRow
          key={row.member.id}
          row={row}
          mine={row.member.id === me}
          photo={photoAt(chapter, row.member.photo)}
        />
      ))}
    </ul>
  );
  return (
    <div className="grid grid-cols-1 gap-32">
      {list(board.top, { 'aria-label': said.top })}
      {board.around.length > 0 && (
        <div className="grid grid-cols-1 gap-8">
          <h2 id={aroundId} className="text-body-sm text-ink-soft">
            {words.around}
          </h2>
          {list(board.around, { 'aria-labelledby': aroundId })}
        </div>
      )}
    </div>
  );
}

/**
 * The asker's own figures of a board, side by side on one line: their XP, and their place where
 * they took one. Under them, why there is no board (Rank is off, or they are not on it) or no
 * place of theirs on one that others have.
 */
export function Yours({
  board,
  period,
  rank,
  chapterName,
}: {
  board: Board;
  period: Period;
  rank: Rank;
  chapterName: string;
}) {
  const said = words.periods[period];
  const why =
    rank.leaderboard === 'off'
      ? words.off(chapterName)
      : !rank.listed
        ? words.alone
        : board.place === null && board.top.length > 0
          ? said.noPlace
          : undefined;
  return (
    <div role="group" aria-label={said.yours} className="grid grid-cols-1 gap-8">
      <div className="flex gap-x-32">
        <Stat figure={text.xp(board.xp)} label={said.xp} />
        {board.place !== null && (
          <Stat figure={words.place(board.place)} label={words.yourPlace(board.shared)} />
        )}
      </div>
      {why && <p className="text-body-sm">{why}</p>}
    </div>
  );
}

/**
 * Rank while it is asked for, or covered while the member is checked again: the segmented
 * control, and on a week the dates and the member's XP, in their own layout and grey. Whatever
 * comes under them comes at the page's foot, so that nothing drawn here moves, whatever the
 * chapter's setting and the member's choice. A season's shape is not known until Rank answers,
 * whether there is one or not, so Rank on its season draws the control alone, and all of the
 * season comes under it.
 */
export const waitingRank = (onSeason: boolean) => (
  <div aria-hidden className="grid grid-cols-1 gap-24">
    <div className="grid grid-cols-2 gap-8 sm:flex">
      {tabs.map(({ id, name }) => (
        <div
          key={id}
          className="inline-flex h-control-dense items-center justify-center rounded-control border border-transparent bg-line px-16 text-body-sm"
        >
          <span className="invisible">{name}</span>
        </div>
      ))}
    </div>
    {!onSeason && (
      <div className="grid grid-cols-1 gap-16">
        {waitingLine(words.tab.thisWeek)}
        <div className="grid gap-4">
          {waitingLine('0', 'text-display')}
          {waitingLine(words.periods.thisWeek.xp)}
        </div>
      </div>
    )}
  </div>
);

/**
 * Rank's three boards, one at a time, chosen by a segmented control: this week's and last week's,
 * each with the dates it runs between, the asker's own figures, and the board itself where they
 * are listed; and the season's, which its own panel draws. Which is shown is the screen's, which
 * draws its cover by it. Rank that opens on its season, as it does after a lead's page for one,
 * gives the keyboard to the season's tab.
 */
export function RankWeeks({
  rank,
  chapter,
  chapterName,
  tab,
  onTab,
  onSeason,
  season,
}: {
  rank: Rank;
  chapter: string;
  chapterName: string;
  tab: Tab;
  onTab: (tab: Tab) => void;
  onSeason: boolean;
  season: ReactNode;
}) {
  const id = useId();
  useLayoutEffect(() => {
    if (onSeason) document.getElementById(tabId(id, 'season'))?.focus();
  }, [onSeason, id]);
  const week = tab === 'season' ? undefined : tab;
  return (
    <div className="grid grid-cols-1 gap-24">
      <Segmented label={words.tabs} id={id} choices={tabs} chosen={tab} onChoose={onTab} />
      <div role="tabpanel" aria-labelledby={tabId(id, tab)} className="grid grid-cols-1 gap-24">
        {week ? (
          <>
            <div className="grid grid-cols-1 gap-16">
              <p className="text-body-sm text-ink-soft">
                {weekDates(rank[week].first, addDays(rank[week].first, 6))}
              </p>
              <Yours board={rank[week]} period={week} rank={rank} chapterName={chapterName} />
            </div>
            {rank.listed && (
              <Rows board={rank[week]} period={week} me={rank.memberId} chapter={chapter} />
            )}
          </>
        ) : (
          season
        )}
      </div>
    </div>
  );
}
