import { dayOfDate, timeZoneOrDevice, type Task, type Tasks } from '@nucleate/shared';
import { text } from '../text';
import { Tag } from '../ui/tag';

const words = text.tasks;

/**
 * Where a task that is not on the board stands, in a line: a draft, a suggestion that waits, or
 * one that was decided against. Who suggested it is said to those who decide; its own member is
 * told that somebody will.
 */
export function standingOf(task: Task, mayPublish: boolean): string {
  if (task.state === 'draft') return words.draft;
  const by = mayPublish && task.suggestedBy ? [words.suggestedBy(task.suggestedBy)] : [];
  if (task.state === 'declined') return [words.notPublished, ...by].join(' · ');
  return by[0] ?? words.waiting;
}

/**
 * What a task is, beside what it says: its team as a tag, the mark of a task every chapter starts
 * with, its size, and the last day to finish it, which is a day of the chapter's calendar and
 * reads the same wherever its reader is. `full` is for the task's own page: the size with the XP
 * it earns, and the facts as a group with a name.
 */
export function TaskFacts({
  task,
  board,
  full = false,
}: {
  task: Task;
  board: Tasks;
  full?: boolean;
}) {
  const team = board.teams.find(({ id }) => id === task.teamId);
  const size = words.sizes[task.size];
  const due = task.due && words.due(dayOfDate(task.due, timeZoneOrDevice(board.timeZone)));
  return (
    <div
      {...(full && { role: 'group', 'aria-label': words.about })}
      className="flex flex-wrap items-center gap-x-8 gap-y-4 text-body-sm text-ink-soft"
    >
      {team && <Tag>{team.name}</Tag>}
      {task.example && <Tag>{words.example}</Tag>}
      <span>
        {[full ? words.withXp(size, board.xp[task.size]) : size, ...(due ? [due] : [])].join(' · ')}
      </span>
    </div>
  );
}
