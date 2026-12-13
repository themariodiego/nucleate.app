import type { Goal, Goals, GoalTask } from '@nucleate/shared/goals';
import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useMe } from '../shell/chapter';
import { goalWords as words, taskWords } from '../text';
import { Button } from '../ui/button';
import { oncePerGesture } from '../ui/keyboard';
import { KeyboardPlace } from '../ui/keyboard-place';
import { Select } from '../ui/select';
import { Tag } from '../ui/tag';
import { inSentence } from '../ui/title-link';
import { goalsApi, type LoadedGoals, useGoalChange } from './goals-api';

interface GoalTasksProps {
  goal: Goal;
  availableTasks: GoalTask[];
  loaded: LoadedGoals;
  fallbackFocus: RefObject<HTMLHeadingElement | null>;
}

/** Linked tasks shown under a goal, plus the picker to link an on-board task and unlink with focus handoff. */
export function GoalLinkedTasks({ goal, availableTasks, loaded, fallbackFocus }: GoalTasksProps) {
  const { chapter, member } = useMe();
  const mutate = useGoalChange(loaded);
  const [selectedTask, setSelectedTask] = useState('');
  const [linking, setLinking] = useState(false);
  const [unlinkingIds, setUnlinkingIds] = useState<ReadonlySet<string>>(() => new Set());
  const selectEl = useRef<HTMLSelectElement>(null);
  const unlinkRefs = useRef(new Map<string, HTMLButtonElement | null>());
  const focusAfterTaskChange = useRef<string | null | undefined>(undefined);

  useLayoutEffect(() => {
    if (focusAfterTaskChange.current === undefined) return;
    const targetId = focusAfterTaskChange.current;
    focusAfterTaskChange.current = undefined;
    const nextBtn = targetId ? unlinkRefs.current.get(targetId) : null;
    (nextBtn ?? selectEl.current ?? fallbackFocus.current)?.focus();
  }, [goal.tasks, fallbackFocus]);

  const linkedIds = new Set(goal.tasks.map((t) => t.id));
  const unlinkedTasks = availableTasks.filter((t) => !linkedIds.has(t.id));
  const taskOptions = Object.fromEntries<string>([
    ['', words.chooseTask],
    ...unlinkedTasks.map((t): [string, string] => [t.id, t.title]),
  ]);

  const linkSelected = async () => {
    const picked = unlinkedTasks.find((t) => t.id === selectedTask);
    if (!picked) return;
    // When linking the last unlinked task, the picker unmounts; move focus to its new Unlink button.
    if (unlinkedTasks.length === 1) focusAfterTaskChange.current = picked.id;
    setLinking(true);
    try {
      const ok = await mutate({
        send: () => goalsApi.linkTask(chapter.slug, member.id, goal.id, picked.id),
        done: words.taskLinked,
        optimistic: (current: Goals) => ({
          ...current,
          goals: current.goals.map((one) =>
            one.id === goal.id ? { ...one, tasks: [...one.tasks, picked] } : one,
          ),
        }),
      });
      if (ok) setSelectedTask('');
    } finally {
      setLinking(false);
    }
  };

  const unlinkTask = async (task: GoalTask, index: number) => {
    setUnlinkingIds((prev) => new Set(prev).add(task.id));
    const nextTask = goal.tasks[index + 1] ?? goal.tasks[index - 1];
    focusAfterTaskChange.current = nextTask?.id ?? null;
    try {
      await mutate({
        send: () => goalsApi.unlinkTask(chapter.slug, member.id, goal.id, task.id),
        done: words.taskUnlinked,
        optimistic: (current: Goals) => ({
          ...current,
          goals: current.goals.map((one) =>
            one.id === goal.id
              ? { ...one, tasks: one.tasks.filter((item) => item.id !== task.id) }
              : one,
          ),
        }),
      });
    } finally {
      setUnlinkingIds((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
    }
  };

  return (
    <KeyboardPlace elseTo={fallbackFocus}>
      <div className="grid grid-cols-1 gap-12 border-t border-line pt-12">
        <p className="text-body-sm text-ink-soft">{words.linkedTasks}</p>
        {goal.tasks.length === 0 ? (
          <p className="text-body-sm text-ink-soft">{words.noTasksLinked}</p>
        ) : (
          <ul aria-label={words.linkedTasksFor(goal.title)} className="grid grid-cols-1 gap-12">
            {goal.tasks.map((task, index) => (
              <li key={task.id} className="grid min-w-0 grid-cols-1 gap-4">
                <Link
                  to="/$chapter/task/$id"
                  params={{ chapter: chapter.slug, id: task.id }}
                  state={{ pressed: true }}
                  className={`inline-flex min-h-control-dense w-fit max-w-full min-w-control-dense items-center py-8 text-body wrap-anywhere ${inSentence}`}
                >
                  {task.title}
                </Link>
                <div className="flex flex-wrap items-center gap-8">
                  <Tag>{taskWords.columns[task.state]}</Tag>
                  <Button
                    ref={(el) => {
                      if (el) unlinkRefs.current.set(task.id, el);
                      else unlinkRefs.current.delete(task.id);
                    }}
                    variant="quiet"
                    dense
                    aria-label={words.unlinkTask(task.title)}
                    loading={unlinkingIds.has(task.id)}
                    {...oncePerGesture(() => void unlinkTask(task, index))}
                  >
                    {words.unlink}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {unlinkedTasks.length > 0 && (
          <div className="grid grid-cols-1 gap-8 sm:flex sm:items-center">
            <div className="grid min-w-0 flex-1 grid-cols-1">
              <Select
                ref={selectEl}
                label={words.linkTaskLabel(goal.title)}
                name={`link-task-${goal.id}`}
                value={selectedTask}
                options={taskOptions}
                onChange={(event) => {
                  setSelectedTask(event.target.value);
                }}
              />
            </div>
            <Button
              variant="secondary"
              dense
              aria-disabled={!selectedTask}
              loading={linking}
              {...oncePerGesture(() => void linkSelected())}
            >
              {words.linkTaskButton}
            </Button>
          </div>
        )}
      </div>
    </KeyboardPlace>
  );
}
