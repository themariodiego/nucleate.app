import type { Goal, Goals } from '@nucleate/shared/goals';
import { Link } from '@tanstack/react-router';
import { Check, Target } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { useMe } from '../shell/chapter';
import { goalWords as words, text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { oncePerGesture } from '../ui/keyboard';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { inSentence } from '../ui/title-link';
import { VerifiedPanel } from '../ui/verified-panel';
import { useMemberRows } from '../use-member-rows';
import { goalsApi, useGoalChange } from './goals-api';

const waiting: ReactNode = (
  <>
    <div aria-hidden className="grid grid-cols-1 gap-12">
      {waitingLine(words.taskLink.about, 'text-body-sm')}
      {waitingLine(words.taskLink.manage, 'text-body-sm')}
    </div>
    <span className="sr-only">{text.load.waiting}</span>
  </>
);

/**
 * Quiet second card on an on-board task's detail screen letting a member link or unlink that task
 * with any of their season goals in one tap. Renders its Card shell and heading immediately while
 * keeping private goals inside `VerifiedPanel` so they never stay on screen when the tab is covered.
 */
export function TaskGoalLink({ taskId }: { taskId: string }) {
  const { chapter, member } = useMe();
  const loaded = useMemberRows(chapter.slug, member.id, goalsApi.read);
  const mutate = useGoalChange(loaded);
  const [busyGoalIds, setBusyGoalIds] = useState<ReadonlySet<string>>(() => new Set());
  const headingRef = useRef<HTMLHeadingElement>(null);
  const data = loaded.state === 'ready' ? loaded.data : undefined;

  const toggle = async (goal: Goal, linked: boolean) => {
    const task = data?.availableTasks.find((t) => t.id === taskId);
    setBusyGoalIds((prev) => new Set(prev).add(goal.id));
    try {
      await mutate({
        send: () =>
          linked
            ? goalsApi.unlinkTask(chapter.slug, member.id, goal.id, taskId)
            : goalsApi.linkTask(chapter.slug, member.id, goal.id, taskId),
        done: linked ? words.taskUnlinked : words.taskLinked,
        optimistic: (current: Goals) => ({
          ...current,
          goals: current.goals.map((one) => {
            if (one.id !== goal.id) return one;
            if (linked) return { ...one, tasks: one.tasks.filter((t) => t.id !== taskId) };
            if (!task || one.tasks.some((t) => t.id === taskId)) return one;
            return { ...one, tasks: [...one.tasks, task] };
          }),
        }),
      });
    } finally {
      setBusyGoalIds((prev) => {
        const next = new Set(prev);
        next.delete(goal.id);
        return next;
      });
    }
  };

  return (
    <Card aria-busy={loaded.state === 'loading' || undefined} className="grid grid-cols-1 gap-16">
      <h2 ref={headingRef} tabIndex={-1} className="text-title-sm">
        {words.taskLink.title}
      </h2>

      <VerifiedPanel key={member.id} ticket={loaded.guard.ticket} data={data} fallback={null}>
        {(goalsData) => (
          <>
            <p className="text-body-sm text-ink-soft">
              {goalsData.goals.length > 0 ? words.taskLink.about : words.taskLink.empty}
            </p>
            {goalsData.goals.length > 0 && (
              <div className="flex max-w-full min-w-0 flex-wrap gap-8">
                {goalsData.goals.map((goal) => {
                  const linked = goal.tasks.some((t) => t.id === taskId);
                  return (
                    <Button
                      key={goal.id}
                      variant={linked ? 'primary' : 'secondary'}
                      dense
                      wrapLabel
                      aria-pressed={linked}
                      loading={busyGoalIds.has(goal.id)}
                      {...oncePerGesture(() => void toggle(goal, linked))}
                    >
                      <Icon icon={linked ? Check : Target} />
                      <span
                        className={`min-w-0 wrap-anywhere ${
                          linked ? 'forced-colors:underline forced-colors:decoration-2' : ''
                        }`}
                      >
                        {goal.title}
                      </span>
                    </Button>
                  );
                })}
              </div>
            )}
            <Link
              to="/$chapter/growth/goals"
              params={{ chapter: chapter.slug }}
              state={{ pressed: true }}
              className={`inline-flex min-h-control-dense w-fit items-center text-body-sm ${inSentence}`}
            >
              {goalsData.goals.length > 0 ? words.taskLink.manage : words.fromGrowth}
            </Link>
          </>
        )}
      </VerifiedPanel>

      {loaded.state === 'loading' && waiting}
      {loaded.state === 'refused' && (
        <NotLoaded says={words.failed} retry={loaded.retry} returnFocus={headingRef} />
      )}
    </Card>
  );
}
