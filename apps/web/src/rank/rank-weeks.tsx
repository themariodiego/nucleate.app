import { addDays } from '@nucleate/shared';
import type { Board, Rank, RankRow } from '@nucleate/shared/rank';
import { useId, useState } from 'react';
import { photoAt } from '../api';
import { weekDates } from '../focus/week-dates';
import { rankWords as words, text } from '../text';
import { Avatar } from '../ui/avatar';
import { Card } from '../ui/card';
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
 * a name longer than the row is cut there. The asker's own row says so in a word, beside its fill.
 */
function Row({ row, mine, chapter }: { row: RankRow; mine: boolean; chapter: string }) {
  const { place, member, xp } = row;
  const podium = place <= 3 ? 'rounded-control bg-accent text-ink' : '';
  return (
    <li
      className={`flex items-center gap-12 py-12 text-body-sm ${mine ? '-mx-12 rounded-field bg-canvas px-12' : ''}`}
    >
      <span className={`w-48 shrink-0 py-4 text-center tabular-nums ${podium}`}>
        {words.place(place)}
      </span>
      <Avatar size="small" name={member.name} src={photoAt(chapter, member.photo)} alt="" />
      <span className="grid min-w-0 flex-1 grid-cols-1">
        <span className="truncate">{member.name}</span>
        <span className="text-ink-soft tabular-nums">
          {mine && `${words.you} · `}
          {`${text.xp(xp)} XP`}
        </span>
      </span>
    </li>
  );
}

/** The top of a week's board, and below a quiet gap the asker with their neighbours. */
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
  if (board.top.length === 0) return <EmptyState>{words.nobody(last)}</EmptyState>;
  const list = (rows: RankRow[], name: string) => (
    <ul aria-label={name} className="grid grid-cols-1 divide-y divide-line">
      {rows.map((row) => (
        <Row key={row.member.id} row={row} mine={row.member.id === me} chapter={chapter} />
      ))}
    </ul>
  );
  return (
    <div className="grid grid-cols-1 gap-32">
      {list(board.top, words.top(last))}
      {board.around.length > 0 && list(board.around, words.around)}
    </div>
  );
}

/** The asker's own figures of a week: their XP, their place where they took one, or why not. */
function Yours({ board, last, listed }: { board: Board; last: boolean; listed: boolean }) {
  const why = !listed ? words.alone : board.place === null ? words.noPlace(last) : undefined;
  return (
    <div role="group" aria-label={words.yours(last)} className="grid grid-cols-1 gap-8">
      <div className="flex flex-wrap gap-x-48 gap-y-16">
        <Stat figure={text.xp(board.xp)} label={words.xpOf(last)} />
        {board.place !== null && (
          <Stat figure={words.place(board.place)} label={words.yourPlace(board.shared)} />
        )}
      </div>
      {why && <p className="text-body-sm">{why}</p>}
    </div>
  );
}

/** The head of the weeks' card while Rank is asked for: its own layout, in grey. */
export const waitingWeeks = (
  <Card aria-busy aria-hidden className="grid grid-cols-1 gap-24">
    <div className="grid grid-cols-2 gap-8 sm:flex">
      {weeks.map(({ id, name }) => (
        <div
          key={id}
          className="inline-flex h-control-dense items-center justify-center rounded-control bg-line px-16 text-body-sm"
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
  </Card>
);

/**
 * This week's board and last week's, one at a time, chosen by a segmented control: each with the
 * dates it runs between, the asker's own figures, and the board itself where they are listed.
 */
export function RankWeeks({ rank, chapter }: { rank: Rank; chapter: string }) {
  const [week, setWeek] = useState<Week>('thisWeek');
  const id = useId();
  const board = rank[week];
  const last = week === 'lastWeek';
  return (
    <Card className="grid grid-cols-1 gap-24">
      <Segmented label={words.weeks} id={id} choices={weeks} chosen={week} onChoose={setWeek} />
      <div role="tabpanel" aria-labelledby={tabId(id, week)} className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-16">
          <p className="text-body-sm text-ink-soft">
            {weekDates(board.first, addDays(board.first, 6))}
          </p>
          <Yours board={board} last={last} listed={rank.listed} />
        </div>
        {rank.listed && <Rows board={board} last={last} me={rank.memberId} chapter={chapter} />}
      </div>
    </Card>
  );
}
