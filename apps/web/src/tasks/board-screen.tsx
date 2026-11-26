import {
  boardStates,
  can,
  isOffBoard,
  isOnBoard,
  liveEvents,
  passesFilter,
  type BoardState,
  type Task,
  type Tasks,
} from '@nucleate/shared';
import { useNavigate } from '@tanstack/react-router';
import { UserRound } from 'lucide-react';
import { useId, useState } from 'react';
import { api, useAnswer, useLive } from '../api';
import { NotLoaded } from '../home-screen';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Chip } from '../ui/chip';
import { Choice } from '../ui/choice';
import { Segmented, tabId } from '../ui/segmented';
import { useWideWindow } from '../ui/window';
import { BoardWaiting, Column, columnTitle, ShownColumn, TaskList } from './board-columns';
import { useKeptFilter } from './board-filter';
import { standingOf } from './task-parts';

const words = text.tasks;
/** A choice of none: the first entry of a filter's menu. */
const none = '';

/**
 * `/<chapter>/board`: the chapter's tasks by state, for every member (story 3.2), and the way to
 * write one. Four columns on a computer, one at a time on a phone with the column names as a
 * segmented control; above them the filters, kept for this member in this browser. A lead or
 * coordinator finds the drafts and the members' suggestions under the board, with a cue near the
 * top when any wait; a member suggests one, and finds their own suggestions there. The board hears
 * from the chapter's store when a task was written, and asks for its tasks anew. The one
 * permissions function says who may what, and the server tells each member only the tasks they
 * may see. Claiming and what follows are stories 3.3 to 3.5: today every task on the board is open.
 */
export function BoardScreen() {
  const { chapter, member } = useMe();
  const loaded = useAnswer(() => api.tasks(chapter.slug));
  useLive(chapter.slug, (event) => {
    if (event === liveEvents.tasks) loaded.refresh();
  });
  const navigate = useNavigate();
  const title = useTitleTakesKeyboard();
  const wide = useWideWindow();
  const [filter, changeFilter] = useKeptFilter(chapter.slug, member.id);
  const [shown, setShown] = useState<BoardState>('open');
  const [columnsId, waitingId] = [useId(), useId()];
  const mayPublish = can(member, 'publish-tasks');
  const board = loaded.state === 'ready' ? loaded.data : undefined;
  const filtered = filter.team !== null || filter.size !== null || filter.mine;
  const inColumn = (state: BoardState) =>
    board?.tasks.filter((task) => task.state === state && passesFilter(task, filter)) ?? [];
  const waiting = board?.tasks.filter(({ state }) => isOffBoard(state)) ?? [];
  // A member's own suggestions that were published stay listed after those that were not, newest
  // first, so that a suggestion never leaves the list without a word of what became of it.
  const published = mayPublish
    ? []
    : (board?.tasks.filter((task) => isOnBoard(task.state) && task.yours) ?? []).reverse();
  const offBoard = [...waiting, ...published];
  const offBoardName = mayPublish ? words.offBoard : words.yourSuggestions;
  const columnOf = (ofBoard: Tasks, state: BoardState) => ({
    state,
    tasks: inColumn(state),
    board: ofBoard,
    filtered,
  });
  return (
    <>
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...title} className="text-title sm:text-title-lg">
            {text.places.board.name}
          </h1>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
          {/* What waits on a lead or coordinator stands under the board: said here, with the way there. */}
          {mayPublish && waiting.length > 0 && (
            <a
              href={`#${waitingId}`}
              className="text-body-sm text-ink underline hover:no-underline"
              onClick={(event) => {
                event.preventDefault();
                document.getElementById(waitingId)?.focus();
              }}
            >
              {words.waitsBelow(waiting.length)}
            </a>
          )}
        </div>
        <Button
          onClick={() => {
            void navigate({ to: '/$chapter/task/new', params: { chapter: chapter.slug } });
          }}
        >
          {mayPublish ? words.newTask : words.suggest}
        </Button>
      </Card>
      <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-24">
        {board && (
          <div
            role="group"
            aria-label={words.filters}
            className="grid grid-cols-2 gap-16 sm:flex sm:flex-wrap sm:items-end"
          >
            <Choice
              label={words.team}
              name="team"
              value={filter.team ?? none}
              options={{
                [none]: words.allTeams,
                ...Object.fromEntries(board.teams.map(({ id, name }) => [id, name])),
              }}
              onChange={(team) => {
                changeFilter({ team: team === none ? null : team });
              }}
            />
            <Choice
              label={words.size}
              name="size"
              value={filter.size ?? none}
              options={{ [none]: words.anySize, ...words.sizes }}
              onChange={(size) => {
                changeFilter({ size: size === none ? null : size });
              }}
            />
            <div className="self-end">
              <Chip
                icon={UserRound}
                selected={filter.mine}
                onClick={() => {
                  changeFilter({ mine: !filter.mine });
                }}
              >
                {words.mine}
              </Chip>
            </div>
          </div>
        )}
        {board && wide && (
          <div className="grid grid-cols-4 gap-24">
            {boardStates.map((state) => (
              <Column key={state} {...columnOf(board, state)} />
            ))}
          </div>
        )}
        {board && !wide && (
          <>
            <Segmented
              label={words.columnsOf}
              id={columnsId}
              choices={boardStates.map((state) => ({
                id: state,
                name: columnTitle(state, inColumn(state).length),
              }))}
              chosen={shown}
              onChoose={setShown}
            />
            <ShownColumn tab={tabId(columnsId, shown)} {...columnOf(board, shown)} />
          </>
        )}
        {loaded.state === 'refused' && <NotLoaded says={words.notLoaded} retry={loaded.retry} />}
        {loaded.state === 'loading' && <BoardWaiting wide={wide} />}
      </Card>
      {board && offBoard.length > 0 && (
        <Card className="grid grid-cols-1 gap-16">
          {/* It can be given the keyboard by the cue above, and is still not a stop for Tab. */}
          <h2 id={waitingId} tabIndex={-1} className="text-title-sm">
            {offBoardName}
          </h2>
          <TaskList
            name={offBoardName}
            tasks={offBoard}
            board={board}
            standing={(task: Task) => standingOf(task, mayPublish)}
          />
        </Card>
      )}
    </>
  );
}
