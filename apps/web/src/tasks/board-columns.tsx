import { boardStates, type BoardState, type Task, type Tasks } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { Bar } from '../home-screen';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { EmptyState } from '../ui/empty-state';
import { waitingBlock as block, waitingLine as line } from '../ui/skeleton';
import { titleLink } from '../ui/title-link';
import { TaskFacts } from './task-parts';

const words = text.tasks;

/**
 * Tasks as a list of rows: each title leads to the task, with its facts or where it stands under
 * it. A row pressed hands the keyboard on to the task's title (`task-screen.tsx`), so that it is
 * never left on nothing when the row has gone.
 */
export function TaskList({
  name,
  tasks,
  board,
  standing,
}: {
  name: string;
  tasks: Task[];
  board: Tasks;
  /** For tasks that are not on the board: where each stands, in place of its facts. */
  standing?: (task: Task) => string;
}) {
  const { chapter } = useMe();
  return (
    <ul aria-label={name} className="grid grid-cols-1 divide-y divide-line">
      {tasks.map((task) => (
        <li key={task.id} className="grid grid-cols-1 gap-4 py-16 first:pt-0 last:pb-0">
          <Link
            to="/$chapter/task/$id"
            params={{ chapter: chapter.slug, id: task.id }}
            state={{ pressed: true }}
            className={titleLink}
          >
            {task.title}
          </Link>
          {standing ? (
            <p className="w-fit text-body-sm break-words text-ink-soft">{standing(task)}</p>
          ) : (
            <TaskFacts task={task} board={board} />
          )}
        </li>
      ))}
    </ul>
  );
}

/** A column's name with how many tasks it holds: "Open 4". */
export const columnTitle = (state: BoardState, count: number) => `${words.columns[state]} ${count}`;

/**
 * What one column holds: its tasks as rows, or one line on what will be here, or, under a filter
 * that leaves it empty, that nothing matches.
 */
function ColumnBody({
  state,
  tasks,
  board,
  filtered,
}: {
  state: BoardState;
  tasks: Task[];
  board: Tasks;
  filtered: boolean;
}) {
  if (tasks.length > 0)
    return <TaskList name={words.columnLists[state]} tasks={tasks} board={board} />;
  return <EmptyState>{filtered ? words.noneMatch : words.columnEmpty[state]}</EmptyState>;
}

/** One column of the board on a computer: its name and count as a heading, over what it holds. */
export function Column({
  state,
  tasks,
  board,
  filtered,
}: {
  state: BoardState;
  tasks: Task[];
  board: Tasks;
  filtered: boolean;
}) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="grid min-w-0 grid-cols-1 content-start gap-16">
      <h2 id={id} className="text-title-sm">
        {words.columns[state]} <span className="text-ink-soft">{tasks.length}</span>
      </h2>
      <ColumnBody state={state} tasks={tasks} board={board} filtered={filtered} />
    </section>
  );
}

/** The one column shown on a phone, named by the tab that chose it. */
export function ShownColumn({
  tab,
  ...column
}: Parameters<typeof ColumnBody>[0] & { tab: string }) {
  return (
    <section role="tabpanel" aria-labelledby={tab} className="grid grid-cols-1 gap-16">
      <ColumnBody {...column} />
    </section>
  );
}

/** Three rows in grey: the fewest a board holds, as a chapter starts with three tasks. */
const rowsWaiting = (
  <div className="grid grid-cols-1 gap-32">
    {[0, 1, 2].map((at) => (
      <div key={at} className="grid grid-cols-1 gap-8">
        {line(words.columnLists.open, 'text-title-sm')}
        {line(words.waiting)}
      </div>
    ))}
  </div>
);

/**
 * The board while its tasks are on their way (`ui/skeleton.tsx`): the filters as grey blocks, and
 * on a computer the four columns, Open with three rows and the others with their one line; on a
 * phone the row of column names and Open's three rows. Nobody reads or reaches any of it.
 */
export function BoardWaiting({ wide }: { wide: boolean }) {
  const control = 'h-control-dense rounded-control';
  return (
    <div aria-hidden className="grid grid-cols-1 gap-24">
      <div className="grid grid-cols-2 gap-16 sm:flex sm:flex-wrap sm:items-end">
        {[words.team, words.size].map((label) => (
          <div key={label} className="grid gap-8 sm:w-96">
            {line(label)}
            {block('h-control-dense rounded-field')}
          </div>
        ))}
        {block(`${control} w-96`)}
      </div>
      {wide ? (
        <div className="grid grid-cols-4 gap-24">
          {boardStates.map((state) => (
            <div key={state} className="grid content-start gap-16">
              <p className="text-title-sm">
                <Bar>{columnTitle(state, 0)}</Bar>
              </p>
              {state === 'open' ? rowsWaiting : line(words.columnEmpty[state])}
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-8">
            {boardStates.map((state) => (
              <div key={state} className={`${control} w-96 bg-line`} />
            ))}
          </div>
          {rowsWaiting}
        </>
      )}
    </div>
  );
}
