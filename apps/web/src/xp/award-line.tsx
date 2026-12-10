import type { Award } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { inSentence } from '../ui/title-link';

const words = text.feed;

/** A task's title in a sentence, leading to the task. */
export function TaskLink({ task }: { task: { id: string; title: string } }) {
  const { chapter } = useMe();
  return (
    <Link
      to="/$chapter/task/$id"
      params={{ chapter: chapter.slug, id: task.id }}
      state={{ pressed: true }}
      className={inSentence}
    >
      {task.title}
    </Link>
  );
}

/**
 * One entry of the reader's own ledger, as a sentence: the XP with what earned it. A task's title
 * leads to the task and an event's to its crew page; focus time and onboarding name nothing; a
 * lead's correction says who made it and gives their reason. Home and the XP history say it alike.
 */
export function AwardLine({ award }: { award: Award }) {
  const { chapter } = useMe();
  if (award.kind === 'correction')
    return (
      <>
        {words.corrected(award.by, award.xp)} “{award.reason}”.
      </>
    );
  const earned = words.earned[award.kind](award.xp);
  // Focus time and onboarding name nothing: their sentence is whole.
  if (!('task' in award) && !('event' in award)) return <>{earned}</>;
  return (
    <>
      {earned} “
      {'event' in award ? (
        <Link
          to="/$chapter/events/$id/crew"
          params={{ chapter: chapter.slug, id: award.event.id }}
          state={{ pressed: true }}
          className={inSentence}
        >
          {award.event.title}
        </Link>
      ) : (
        <TaskLink task={award.task} />
      )}
      ”.
    </>
  );
}
