import type { Goal, Goals } from '@nucleate/shared/goals';
import { Link } from '@tanstack/react-router';
import { Target } from 'lucide-react';
import { useState } from 'react';
import { useMe } from '../shell/chapter';
import { goalWords as words } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { Icon } from '../ui/icon';
import { oncePerGesture } from '../ui/keyboard';
import { inSentence } from '../ui/title-link';
import { VerifiedPanel } from '../ui/verified-panel';
import { useMemberRows } from '../use-member-rows';
import { goalsApi, useGoalChange } from './goals-api';

/**
 * Quiet second card on an on-board task's detail screen letting a member link or unlink that task
 * with any of their season goals in one tap. Wrapped in `VerifiedPanel` so private goals never
 * stay on screen when the tab is covered.
 */
export function TaskGoalLink({ taskId }: { taskId: string }) {
  const { chapter, member } = useMe();
  const loaded = useMemberRows(chapter.slug, member.id, goalsApi.read);
  const mutate = useGoalChange(loaded);
  const [busyGoalId, setBusyGoalId] = useState<string | null>(null);
  const data = loaded.state === 'ready' ? loaded.data : undefined;

  const toggle = async (goal: Goal, linked: boolean) => {
    const task = data?.availableTasks.find((t) => t.id === taskId);
    setBusyGoalId(goal.id);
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
    setBusyGoalId(null);
  };

  return (
    <VerifiedPanel key={member.id} ticket={loaded.guard.ticket} data={data} fallback={null}>
      {(goalsData) => (
        <Card className="grid grid-cols-1 gap-16">
          <div className="grid grid-cols-1 gap-4">
            <h2 className="text-title-sm">{words.taskLink.title}</h2>
            <p className="text-body-sm text-ink-soft">
              {goalsData.goals.length > 0 ? words.taskLink.about : words.taskLink.empty}
            </p>
          </div>
          {goalsData.goals.length > 0 && (
            <div className="flex flex-wrap gap-8">
              {goalsData.goals.map((goal) => {
                const linked = goal.tasks.some((t) => t.id === taskId);
                return (
                  <Button
                    key={goal.id}
                    variant="secondary"
                    dense
                    wrapLabel
                    aria-pressed={linked}
                    loading={busyGoalId === goal.id}
                    {...oncePerGesture(() => void toggle(goal, linked))}
                  >
                    <Icon icon={Target} />
                    {goal.title}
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
        </Card>
      )}
    </VerifiedPanel>
  );
}
