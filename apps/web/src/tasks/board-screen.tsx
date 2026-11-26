import { can, isOffBoard, type Task, type Tasks } from '@nucleate/shared';
import { Link, useNavigate } from '@tanstack/react-router';
import { api, useAnswer } from '../api';
import { Bar, NotLoaded } from '../home-screen';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { titleLink } from '../ui/title-link';
import { standingOf, TaskFacts } from './task-parts';

const words = text.tasks;

/** Tasks as a list of rows: each title leads to the task, with its facts or where it stands under it. */
function TaskList({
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
            className={titleLink}
          >
            {task.title}
          </Link>
          {standing ? (
            <p className="text-body-sm break-words text-ink-soft">{standing(task)}</p>
          ) : (
            <TaskFacts task={task} board={board} />
          )}
        </li>
      ))}
    </ul>
  );
}

/** Two tasks in grey while the list is on its way: a title and a line under it, each. */
const listWaiting = (
  <div aria-hidden className="grid grid-cols-1 gap-32">
    {[0, 1].map((at) => (
      <div key={at} className="grid grid-cols-1 gap-8">
        <p className="text-title-sm">
          <Bar>{words.openTasks}</Bar>
        </p>
        <p className="text-body-sm">
          <Bar>{words.waiting}</Bar>
        </p>
      </div>
    ))}
  </div>
);

/**
 * `/<chapter>/board`: the chapter's published tasks, for every member, and the way to write one.
 * A lead or coordinator writes a task, and finds the drafts and the members' suggestions under the
 * board; a member suggests one, and finds their own suggestions there, each with what became of
 * it. The one permissions
 * function says who may what, and the server tells each member only the tasks they may see.
 * Columns, filters and claiming are stories 3.2 and 3.3: today every published task is open.
 */
export function BoardScreen() {
  const { chapter, member } = useMe();
  const loaded = useAnswer(() => api.tasks(chapter.slug));
  const navigate = useNavigate();
  const title = useTitleTakesKeyboard();
  const mayPublish = can(member, 'publish-tasks');
  const board = loaded.state === 'ready' ? loaded.data : undefined;
  // Every task on the board is open today: nobody holds one before story 3.3.
  const open = board?.tasks.filter(({ state }) => !isOffBoard(state)) ?? [];
  const waiting = board?.tasks.filter(({ state }) => isOffBoard(state)) ?? [];
  // A member's own suggestions that were published stay listed after those that were not, newest
  // first, so that a suggestion never leaves the list without a word of what became of it.
  const published = mayPublish ? [] : open.filter(({ yours }) => yours).reverse();
  const offBoard = [...waiting, ...published];
  const offBoardName = mayPublish ? words.offBoard : words.yourSuggestions;
  return (
    <>
      <Card className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h1 {...title} className="text-title sm:text-title-lg">
            {text.places.board.name}
          </h1>
          <p className="text-body-sm text-ink-soft">{words.whatFor}</p>
        </div>
        <Button
          onClick={() => {
            void navigate({ to: '/$chapter/task/new', params: { chapter: chapter.slug } });
          }}
        >
          {mayPublish ? words.newTask : words.suggest}
        </Button>
      </Card>
      <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-16">
        <h2 className="text-title-sm">
          {words.open} {board && <span className="text-ink-soft">{open.length}</span>}
        </h2>
        {board && open.length === 0 && <EmptyState>{words.noneOpen}</EmptyState>}
        {board && open.length > 0 && <TaskList name={words.openTasks} tasks={open} board={board} />}
        {loaded.state === 'refused' && <NotLoaded says={words.notLoaded} retry={loaded.retry} />}
        {loaded.state === 'loading' && listWaiting}
      </Card>
      {board && offBoard.length > 0 && (
        <Card className="grid grid-cols-1 gap-16">
          <h2 className="text-title-sm">{offBoardName}</h2>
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
