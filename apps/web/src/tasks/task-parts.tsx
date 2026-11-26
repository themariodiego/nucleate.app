import {
  dayOfDate,
  timeZoneOrDevice,
  type Holder,
  type OffBoardState,
  type Task,
  type Tasks,
} from '@nucleate/shared';
import { photoAt } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Tag } from '../ui/tag';

const words = text.tasks;

/**
 * Where a task that is not on the board stands, in a line, for the lists under the board and a
 * suggestion's own page: a draft, a suggestion that waits, or one that was decided against. Who
 * suggested it is said to those who decide. Its own member is told what became of it and what
 * they can do next: that somebody will decide, or that it was not published and whom to ask. A
 * suggestion that is published leaves these lists; a notification says so (story 3.3).
 */
export function standingOf(task: Task & { state: OffBoardState }, mayPublish: boolean): string {
  if (task.state === 'draft') return words.draft;
  const by = mayPublish && task.suggestedBy ? [words.suggestedBy(task.suggestedBy)] : [];
  if (task.state === 'suggested') return by[0] ?? words.waiting;
  return mayPublish ? [words.notPublished, ...by].join(' · ') : words.notPublishedYours;
}

/**
 * Who holds a task (story 3.3): their photo, 32 pixels, and beside it their name, or on the
 * task's own page what they are to the reader ("You hold this task.", "Held by Nora Example").
 * One line, whatever the width: a name too long for a board's column of 186 pixels, at 1024,
 * is cut with an ellipsis after the photo, and read whole on the task's page.
 */
export function HolderLine({ holder, says = holder.name }: { holder: Holder; says?: string }) {
  const { chapter } = useMe();
  return (
    <div className="flex min-w-0 items-center gap-8 text-body-sm">
      <Avatar size="small" name={holder.name} src={photoAt(chapter.slug, holder.photo)} alt="" />
      <span className="min-w-0 truncate">{says}</span>
    </div>
  );
}

/**
 * What a task is, beside what it says: its team as a tag, the mark of a task every chapter starts
 * with, its size, and the last day to finish it, which is a day of the chapter's calendar and
 * reads the same wherever its reader is. `full` is for the task's own page: the size with the XP
 * it earns.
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
    <div className="flex flex-wrap items-center gap-x-8 gap-y-4 text-body-sm text-ink-soft">
      {team && <Tag>{team.name}</Tag>}
      {task.example && <Tag>{words.example}</Tag>}
      <span>
        {[full ? words.withXp(size, board.xp[task.size]) : size, ...(due ? [due] : [])].join(' · ')}
      </span>
    </div>
  );
}
