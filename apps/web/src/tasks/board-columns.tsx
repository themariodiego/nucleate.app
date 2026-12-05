import { boardStates, type BoardState, type Task, type Tasks } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useId } from 'react';
import { photoAt } from '../api';
import { Bar } from '../ui/skeleton';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { EmptyState } from '../ui/empty-state';
import { waitingBlock as block, waitingLine as line } from '../ui/skeleton';
import { Tag } from '../ui/tag';
import { titleLink } from '../ui/title-link';
import { HolderLine, TaskFacts } from './task-parts';

const words = text.tasks;

/**
 * Tasks as a list of rows: each title leads to the task, with its facts or where it stands under
 * it, and under those who holds it, while somebody does (story 3.3), and, while it is in review,
 * who will review it (story 3.4). A row pressed hands the keyboard on to the task's title
 * (`task-screen.tsx`), so that it is never left on nothing when the row has gone.
 */
export function TaskList<Listed extends Task>({
  name,
  tasks,
  board,
  standing,
}: {
  name: string;
  tasks: Listed[];
  board: Tasks;
  /** For tasks that are not on the board: where each stands, in place of its facts. */
  standing?: (task: Listed) => string;
}) {
  const { chapter } = useMe();
  return (
    <ul aria-label={name} className="grid grid-cols-1 divide-y divide-line">
      {tasks.map((task) => (
        <li key={task.id} className="grid grid-cols-1 gap-4 py-16 first:pt-0 last:pb-0">
          <Link
            data-member-focus={'board-task:' + task.id}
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
          {task.holder && (
            <HolderLine
              cut
              name={task.holder.name}
              photo={photoAt(chapter.slug, task.holder.photo)}
            />
          )}
          {task.state === 'in review' && task.reviewer && (
            <HolderLine
              cut
              name={task.reviewer.name}
              photo={photoAt(chapter.slug, task.reviewer.photo)}
              says={words.willReviewOnCard(task.reviewer.name)}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

/** A column's name with its count: "Open 4", or "Open 1 of 4" while a filter is on. */
export const columnTitle = (state: BoardState, count: number | string) =>
  `${words.columns[state]} ${count}`;

interface ColumnOf {
  state: BoardState;
  tasks: Task[];
  board: Tasks;
  /** The count as words while a filter is on ("1 of 4"); none while it is off, and the count is the tasks'. */
  count: string | undefined;
}

/**
 * What one column holds: its tasks as rows, or one line on what will be here, or, under a filter
 * that leaves it empty, that nothing matches.
 */
function ColumnBody({ state, tasks, board, count }: ColumnOf) {
  if (tasks.length > 0)
    return <TaskList name={words.columnLists[state]} tasks={tasks} board={board} />;
  return <EmptyState>{count ? words.noneMatch : words.columnEmpty[state]}</EmptyState>;
}

/** One column of the board on a computer: its name and count as a heading, over what it holds. */
export function Column(column: ColumnOf) {
  const id = useId();
  const { state, tasks, count } = column;
  return (
    <section aria-labelledby={id} className="grid min-w-0 grid-cols-1 content-start gap-16">
      <h2 id={id} className="text-title-sm">
        {words.columns[state]} <span className="text-ink-soft">{count ?? tasks.length}</span>
      </h2>
      <ColumnBody {...column} />
    </section>
  );
}

/** The one column shown on a phone, named by the tab that chose it. */
export function ShownColumn({ tab, ...column }: ColumnOf & { tab: string }) {
  return (
    <section role="tabpanel" aria-labelledby={tab} className="grid grid-cols-1 gap-16">
      <ColumnBody {...column} />
    </section>
  );
}

/**
 * Three rows in grey, the fewest a board holds, as a chapter starts with three tasks, each shaped
 * like the card that replaces it: a title that takes two lines in a column of a computer's board
 * and one on a phone, as the chapter's own do, with a tag and a size under it.
 */
const rowsWaiting = (
  <div className="grid grid-cols-1 divide-y divide-line">
    {[0, 1, 2].map((at) => (
      <div key={at} className="grid grid-cols-1 gap-4 py-16 first:pt-0 last:pb-0">
        <p className="inline-flex min-h-control-dense w-fit max-w-full items-center py-8 text-title-sm">
          <Bar>{words.noneMatch}</Bar>
        </p>
        <div className="flex flex-wrap items-center gap-x-8 gap-y-4 text-body-sm">
          <Tag>{'\u00a0'.repeat(8)}</Tag>
          {line(words.sizes.medium)}
        </div>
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
          <div className="grid grid-cols-2 gap-8 border-t border-line pt-24 sm:flex sm:flex-wrap">
            {boardStates.map((state) => (
              <div key={state} className={`${control} bg-line sm:w-96`} />
            ))}
          </div>
          {rowsWaiting}
        </>
      )}
    </div>
  );
}
