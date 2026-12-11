import {
  goalRefusedSchema,
  goalsSchema,
  type GoalRefusal,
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

interface MutationTrack {
  seq: number;
  inFlight: number;
  overlapped: boolean;
}

const tracks = new WeakMap<LoadedGoals['guard'], MutationTrack>();

function trackOf(guard: LoadedGoals['guard']): MutationTrack {
  let track = tracks.get(guard);
  if (!track) {
    track = { seq: 0, inFlight: 0, overlapped: false };
    tracks.set(guard, track);
  }
  return track;
}

/**
 * Sends a season-goal mutation with optimistic UI update and clean rollback on failure.
 * Keeps `guard.deny` strictly for 401/412 (checked before rolling back stale data); object-scoped
 * 403/404 refusals call `ticket.report` so a missing goal or role change never drops the chapter
 * shell, then show `notSaved` and refresh. Concurrent/out-of-order responses and rollbacks always
 * refresh so overlapping toggles never leave stale UI.
 */
export function useGoalChange(loaded: LoadedGoals) {
  const showToast = useToast();
  return async ({
    send,
    done,
    optimistic,
    onRefused,
  }: {
    send: () => Promise<Goals>;
    done: string;
    optimistic?: (current: Goals) => Goals;
    onRefused?: (reason: GoalRefusal) => void;
  }): Promise<boolean> => {
    const ticket = loaded.guard.ticket();
    if (!ticket) return false;
    const track = trackOf(loaded.guard);
    if (track.inFlight > 0) track.overlapped = true;
    track.inFlight += 1;
    const order = ++track.seq;
    const before = loaded.state === 'ready' ? loaded.data : undefined;
    if (before && optimistic) {
      const preview = optimistic(before);
      ticket.update({ memberId: preview.memberId, data: preview });
    }
    try {
      const data = await send();
      track.inFlight = Math.max(0, track.inFlight - 1);
      if (!ticket.current()) return false;
      const needRefresh = order !== track.seq || track.overlapped;
      if (track.inFlight === 0) track.overlapped = false;
      if (order === track.seq) {
        if (!ticket.update({ memberId: data.memberId, data })) return false;
      }
      showToast({ message: done });
      if (needRefresh && track.inFlight === 0) loaded.refresh();
      return true;
    } catch (error) {
      track.inFlight = Math.max(0, track.inFlight - 1);
      if (track.inFlight === 0) track.overlapped = false;
      if (!ticket.current()) return false;
      if (memberChanged(error) || responseStatus(error) === 401) {
        loaded.guard.deny(error);
        return false;
      }
      if (before && optimistic) {
        ticket.update({ memberId: before.memberId, data: before });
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
        onRefused?.(refused);
        showToast({ message: words.limitToast });
        loaded.refresh();
        return false;
      }
      if (refused === 'changed') {
        onRefused?.(refused);
        showToast({ message: words.changedToast });
        loaded.refresh();
        return false;
      }
      const answered = wasAnswered(error);
      showToast({ message: answered ? words.notSaved : words.noAnswer });
      loaded.refresh();
      return false;
    }
  };
}
