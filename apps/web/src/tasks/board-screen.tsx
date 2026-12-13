import { useMemberTasks } from './task-data';
import {
  boardStates,
  can,
  isOffBoard,
  liveEvents,
  noFilter,
  passesFilter,
  type BoardState,
  type OffBoardState,
  type Task,
  type Tasks,
} from '@nucleate/shared';
import { useNavigate } from '@tanstack/react-router';
import { UserRound } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useMemo, useState } from 'react';
import { useMemberFocus } from '../ui/member-focus';
import { useLive } from '../api';
import { onOfflineSynced } from '../pwa/offline-queue';
import { NotLoaded } from '../ui/not-loaded';
import { Bar } from '../ui/skeleton';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { taskWords as words, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Chip } from '../ui/chip';
import { Choice } from '../ui/choice';
import { Segmented, tabId } from '../ui/segmented';
import { useWideWindow } from '../ui/window';
import { BoardWaiting, Column, columnTitle, ShownColumn, TaskList } from './board-columns';
import { useKeptFilter } from './board-filter';
import { standingOf } from './task-parts';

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
 * may see. A task on the board is claimed, given back and assigned on its own page (story 3.3);
 * handing it in and reviewing it are stories 3.4 and 3.5.
 */
export function BoardScreen() {
  const { chapter, member } = useMe();
  const { remember, restore } = useMemberFocus();
  const loaded = useMemberTasks(chapter.slug, member.id, remember);
  useLayoutEffect(() => {
    restore(loaded.state, (key) => {
      if (key.startsWith('board-task:')) {
        const fallback =
          document.querySelector<HTMLElement>('[data-member-focus^="board-task:"]') ??
          document.querySelector<HTMLElement>('main h1');
        fallback?.focus();
      }
      return true;
    });
  }, [loaded.state, restore]);
  useLive(chapter.slug, {
    onEvent: (event) => {
      if (event === liveEvents.tasks) loaded.refresh();
    },
    onReopen: loaded.refresh,
  });
  useEffect(
    () => onOfflineSynced(chapter.slug, member.id, loaded.refresh),
    [chapter.slug, member.id, loaded.refresh],
  );
  const navigate = useNavigate();
  const title = useTitleTakesKeyboard();
  const wide = useWideWindow();
  const [filter, changeFilter] = useKeptFilter(chapter.slug, member.id);
  const [shown, setShown] = useState<BoardState>('open');
  const [columnsId, waitingId] = [useId(), useId()];
  const mayPublish = can(member, 'publish-tasks');
  const board = loaded.state === 'ready' ? loaded.data : undefined;
  const filtered = filter.team !== null || filter.size !== null || filter.mine;
  // Pre-group columns once per board/filter change so tapping between columns on a phone is O(1).
  const { allByState, shownByState, offBoard } = useMemo(() => {
    const all: Record<BoardState, Task[]> = {
      open: [],
      'in progress': [],
      'in review': [],
      done: [],
    };
    const shownTasks: Record<BoardState, Task[]> = {
      open: [],
      'in progress': [],
      'in review': [],
      done: [],
    };
    const waiting: (Task & { state: OffBoardState })[] = [];
    for (const task of board?.tasks ?? []) {
      if (isOffBoard(task.state)) {
        waiting.push(task as Task & { state: OffBoardState });
      } else {
        all[task.state].push(task);
        if (!filtered || passesFilter(task, filter, member.id)) {
          shownTasks[task.state].push(task);
        }
      }
    }
    return { allByState: all, shownByState: shownTasks, offBoard: waiting };
  }, [board, filter, filtered, member.id]);
  const offBoardName = mayPublish ? words.offBoard : words.yourSuggestions;
  const columnOf = (ofBoard: Tasks, state: BoardState) => ({
    state,
    tasks: shownByState[state],
    board: ofBoard,
    // While a filter is on, the count says what is shown of what the column holds: "1 of 4".
    count: filtered ? words.ofAll(shownByState[state].length, allByState[state].length) : undefined,
  });
  return (
    <>
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...title} tabIndex={-1} className="text-title sm:text-title-lg">
            {text.places.board.name}
          </h1>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
          {/* What waits on a lead or coordinator stands under the board: said here, with the way
              there. The line keeps its room from the first moment, so nothing under it moves when
              the tasks arrive, whether or not anything waits. */}
          {mayPublish && (
            <p className="min-h-line text-body-sm">
              {!board && (
                <span aria-hidden>
                  <Bar>{words.waitsBelow(2)}</Bar>
                </span>
              )}
              {board && offBoard.length > 0 && (
                <a
                  href={`#${waitingId}`}
                  className="text-ink underline hover:no-underline"
                  onClick={(event) => {
                    event.preventDefault();
                    document.getElementById(waitingId)?.focus();
                  }}
                >
                  {words.waitsBelow(offBoard.length)}
                </a>
              )}
            </p>
          )}
        </div>
        {/* As wide as a form, and no wider, where the board's column is wider than one. */}
        <div className="grid grid-cols-1 lg:max-w-form">
          <Button
            onClick={() => {
              void navigate({ to: '/$chapter/task/new', params: { chapter: chapter.slug } });
            }}
          >
            {mayPublish ? words.newTask : words.suggest}
          </Button>
        </div>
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
            <div className="flex items-end gap-8 self-end">
              <Chip
                icon={UserRound}
                selected={filter.mine}
                onClick={() => {
                  changeFilter({ mine: !filter.mine });
                }}
              >
                {words.mine}
              </Chip>
              {/* While anything is filtered, the way to see everything again stands beside the filters. */}
              {filtered && (
                <Button
                  variant="quiet"
                  dense
                  onClick={() => {
                    changeFilter(noFilter);
                  }}
                >
                  {words.clearFilters}
                </Button>
              )}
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
            {/* A line parts the columns' names from the filters, which are pills too. */}
            <div className="border-t border-line pt-24">
              <Segmented
                label={words.columnsOf}
                id={columnsId}
                choices={boardStates.map((state) => ({
                  id: state,
                  name: columnTitle(
                    state,
                    columnOf(board, state).count ?? shownByState[state].length,
                  ),
                }))}
                chosen={shown}
                onChoose={setShown}
              />
            </div>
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
            standing={(task) => standingOf(task, mayPublish)}
          />
        </Card>
      )}
    </>
  );
}
