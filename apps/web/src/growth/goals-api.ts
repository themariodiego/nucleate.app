import {
  goalRefusedSchema,
  goalsSchema,
  type Goals,
  type NewGoal,
  type UpdateGoal,
} from '@nucleate/shared/goals';
import { ask, conflictOf, memberChanged, responseStatus, wasAnswered } from '../api';
import { goalWords as words } from '../text';
import { useToast } from '../ui/toast';
import type { useMemberRows } from '../use-member-rows';

const as = (member: string) => ({ 'X-Expected-Member': member });
const read = async (answer: Promise<Response>) => goalsSchema.parse(await (await answer).json());

/** The routes of Season goals (story 9.2), each bound to the member the tab was opened as. */
export const goalsApi = {
  read: (chapter: string, member: string) =>
    read(ask(`/api/c/${chapter}/goals`, 'GET', undefined, as(member))),
  create: (chapter: string, member: string, goal: NewGoal) =>
    read(ask(`/api/c/${chapter}/goals`, 'POST', goal, as(member))),
  update: (chapter: string, member: string, id: string, change: UpdateGoal) =>
    read(ask(`/api/c/${chapter}/goals/${encodeURIComponent(id)}`, 'PATCH', change, as(member))),
  remove: (chapter: string, member: string, id: string) =>
    read(ask(`/api/c/${chapter}/goals/${encodeURIComponent(id)}`, 'DELETE', undefined, as(member))),
  linkTask: (chapter: string, member: string, goalId: string, taskId: string) =>
    read(
      ask(
        `/api/c/${chapter}/goals/${encodeURIComponent(goalId)}/tasks`,
        'POST',
        { taskId },
        as(member),
      ),
    ),
  unlinkTask: (chapter: string, member: string, goalId: string, taskId: string) =>
    read(
      ask(
        `/api/c/${chapter}/goals/${encodeURIComponent(goalId)}/tasks/${encodeURIComponent(taskId)}`,
        'DELETE',
        undefined,
        as(member),
      ),
    ),
  refused: async (error: unknown) => {
    const said: unknown = await conflictOf(error)
      ?.json()
      .catch(() => undefined);
    return goalRefusedSchema.safeParse(said).data?.refused;
  },
};

export type LoadedGoals = ReturnType<typeof useMemberRows<Goals>>;

/**
 * Sends a season-goal mutation with optimistic UI update and clean rollback on failure.
 * Keeps `guard.deny` strictly for 401/412; object-scoped 403/404 refusals call `ticket.report`
 * so a missing goal or role change never drops the chapter shell, then show `notSaved` and refresh.
 */
export function useGoalChange(loaded: LoadedGoals) {
  const showToast = useToast();
  return async ({
    send,
    done,
    optimistic,
  }: {
    send: () => Promise<Goals>;
    done: string;
    optimistic?: (current: Goals) => Goals;
  }): Promise<boolean> => {
    const ticket = loaded.guard.ticket();
    if (!ticket) return false;
    const before = loaded.state === 'ready' ? loaded.data : undefined;
    if (before && optimistic) {
      const preview = optimistic(before);
      ticket.update({ memberId: preview.memberId, data: preview });
    }
    try {
      const data = await send();
      if (ticket.update({ memberId: data.memberId, data })) {
        showToast({ message: done });
        return true;
      }
      return false;
    } catch (error) {
      if (!ticket.current()) return false;
      if (before && optimistic) {
        ticket.update({ memberId: before.memberId, data: before });
      }
      if (memberChanged(error) || responseStatus(error) === 401) {
        loaded.guard.deny(error);
        return false;
      }
      const status = responseStatus(error);
      if (status === 403 || status === 404) {
        ticket.report(error);
        showToast({ message: words.notSaved });
        loaded.refresh();
        return false;
      }
      const refused = await goalsApi.refused(error);
      if (refused === 'limit') {
        showToast({ message: words.limitToast });
        loaded.refresh();
        return false;
      }
      if (refused === 'changed') {
        showToast({ message: words.changedToast });
        loaded.refresh();
        return false;
      }
      const answered = wasAnswered(error);
      showToast({ message: answered ? words.notSaved : words.noAnswer });
      if (!answered) loaded.refresh();
      return false;
    }
  };
}
