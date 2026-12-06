import {
  dayOfDate,
  timeZoneOrDevice,
  type OffBoardState,
  type Task,
  type Tasks,
} from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useMe } from '../shell/chapter';
import { inSentence } from '../ui/title-link';
import { Fragment, type ReactNode, type Ref } from 'react';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Tag } from '../ui/tag';

const words = text.tasks;

/**
 * A web address as a line of text that breaks at its own marks: after each slash, dot, hyphen and
 * the like a line may end (`<wbr>`), so a link too long for its line is read in whole pieces and
 * not cut inside a word. The address itself is unchanged: a break opportunity is no letter.
 */
export function breakable(address: string): ReactNode {
  const pieces = address.split(/(?<=[/.?&=_#-])/);
  return pieces.map((piece, at) => (
    <Fragment key={`${at}-${piece}`}>
      {at > 0 && <wbr />}
      {piece}
    </Fragment>
  ));
}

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
 * task's own page what they are to the reader ("You hold this task.", "Held by Nora Example.").
 * On a board card (`cut`) it is one line whatever the width: a name too long for a column of 186
 * pixels, at 1024, is cut with an ellipsis after the photo. On the task's page the words wrap, so
 * that a name is read whole. The line can be given the keyboard: it is where the keyboard goes
 * when the task's controls leave the page (`KeyboardPlace`).
 */
export function HolderLine({
  name,
  photo,
  says = name,
  cut = false,
  ref,
}: {
  name: string;
  /** Where the holder's photo is shown from, or nothing for their letters. */
  photo: string | undefined;
  says?: string;
  cut?: boolean;
  ref?: Ref<HTMLDivElement>;
}) {
  return (
    <div
      ref={ref}
      tabIndex={ref ? -1 : undefined}
      className={`flex min-w-0 gap-8 text-body-sm ${cut ? 'items-center' : 'items-start'}`}
    >
      <Avatar size="small" name={name} src={photo} alt="" />
      <span className={cut ? 'min-w-0 truncate' : 'min-w-0 self-center wrap-anywhere'}>{says}</span>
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
  const { chapter } = useMe();
  const team = board.teams.find(({ id }) => id === task.teamId);
  const size = words.sizes[task.size];
  const due = task.due && words.due(dayOfDate(task.due, timeZoneOrDevice(board.timeZone)));
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-4 text-body-sm text-ink-soft">
      {task.event && (
        <Link
          to="/$chapter/events/$id"
          params={{ chapter: chapter.slug, id: task.event.id }}
          state={{ pressed: 'ifUnclaimed' }}
          className={`inline-flex min-h-control-dense min-w-control-dense max-w-full items-center wrap-anywhere ${inSentence}`}
        >
          {task.event.title}
        </Link>
      )}
      {team && <Tag>{team.name}</Tag>}
      {task.example && <Tag>{words.example}</Tag>}
      <span>
        {[full ? words.withXp(size, board.xp[task.size]) : size, ...(due ? [due] : [])].join(' · ')}
      </span>
    </div>
  );
}
