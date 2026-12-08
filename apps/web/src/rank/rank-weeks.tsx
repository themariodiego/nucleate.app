import { addDays } from '@nucleate/shared';
import type { Board, Rank, RankRow } from '@nucleate/shared/rank';
import { useId, useState } from 'react';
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

type Week = 'thisWeek' | 'lastWeek';
const weeks = [
  { id: 'thisWeek', name: words.thisWeek },
  { id: 'lastWeek', name: words.lastWeek },
] as const;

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
 * The top of a week's board, and below a quiet gap, under its own small heading, the asker with
 * their neighbours. Nobody with a place is the empty state, with the way to the work that takes
 * one while the week is still on.
 */
function Rows({
  board,
  last,
  me,
  chapter,
}: {
  board: Board;
  last: boolean;
  me: string;
  chapter: string;
}) {
  const navigate = useNavigate();
  const aroundId = useId();
  if (board.top.length === 0) {
    // Board's title takes the keyboard, as it does for every way into a place from the page.
    const toBoard = () =>
      void navigate({
        to: '/$chapter/$place',
        params: { chapter, place: 'board' },
        state: { pressed: true },
      });
    return (
      <EmptyState
        action={
          last ? undefined : (
            <Button variant="secondary" onClick={toBoard}>
              {words.findTask}
            </Button>
          )
        }
      >
        {words.nobody(last)}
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
      {list(board.top, { 'aria-label': words.top(last) })}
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
 * The asker's own figures of a week, side by side on one line: their XP, and their place where
 * they took one. Under them, why there is no board (Rank is off, or they are not on it) or no
 * place of theirs on one that others have.
 */
function Yours({
  board,
  last,
  rank,
  chapterName,
}: {
  board: Board;
  last: boolean;
  rank: Rank;
  chapterName: string;
}) {
  const why =
    rank.leaderboard === 'off'
      ? words.off(chapterName)
      : !rank.listed
        ? words.alone
        : board.place === null && board.top.length > 0
          ? words.noPlace(last)
          : undefined;
  return (
    <div role="group" aria-label={words.yours(last)} className="grid grid-cols-1 gap-8">
      <div className="flex gap-x-32">
        <Stat figure={text.xp(board.xp)} label={words.xpOf(last)} />
        {board.place !== null && (
          <Stat figure={words.place(board.place)} label={words.yourPlace(board.shared)} />
        )}
      </div>
      {why && <p className="text-body-sm">{why}</p>}
    </div>
  );
}

/**
 * Rank's weeks while they are asked for: the segmented control, the dates and the member's XP,
 * in their own layout and grey. Whatever comes under the figures comes at the page's foot, so
 * that nothing drawn here moves, whatever the chapter's setting and the member's choice.
 */
export const waitingWeeks = (
  <div aria-hidden className="grid grid-cols-1 gap-24">
    <div className="grid grid-cols-2 gap-8 sm:flex">
      {weeks.map(({ id, name }) => (
        <div
          key={id}
          className="inline-flex h-control-dense items-center justify-center rounded-control border border-transparent bg-line px-16 text-body-sm"
        >
          <span className="invisible">{name}</span>
        </div>
      ))}
    </div>
    <div className="grid grid-cols-1 gap-16">
      {waitingLine(words.thisWeek)}
      <div className="grid gap-4">
        {waitingLine('0', 'text-display')}
        {waitingLine(words.xpOf(false))}
      </div>
    </div>
  </div>
);

/**
 * This week's board and last week's, one at a time, chosen by a segmented control: each with the
 * dates it runs between, the asker's own figures, and the board itself where they are listed.
 */
export function RankWeeks({
  rank,
  chapter,
  chapterName,
}: {
  rank: Rank;
  chapter: string;
  chapterName: string;
}) {
  const [week, setWeek] = useState<Week>('thisWeek');
  const id = useId();
  const board = rank[week];
  const last = week === 'lastWeek';
  return (
    <div className="grid grid-cols-1 gap-24">
      <Segmented label={words.weeks} id={id} choices={weeks} chosen={week} onChoose={setWeek} />
      <div role="tabpanel" aria-labelledby={tabId(id, week)} className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-16">
          <p className="text-body-sm text-ink-soft">
            {weekDates(board.first, addDays(board.first, 6))}
          </p>
          <Yours board={board} last={last} rank={rank} chapterName={chapterName} />
        </div>
        {rank.listed && <Rows board={board} last={last} me={rank.memberId} chapter={chapter} />}
      </div>
    </div>
  );
}
