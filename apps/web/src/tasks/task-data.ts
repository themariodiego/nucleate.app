import { activitySchema, tasksSchema } from '@nucleate/shared';
import { useRef } from 'react';
import { ask, requiresAccessCheck } from '../api';
import { useTabMember } from '../use-tab-member';

/** The store checks this member inside the same transaction that selects the visible rows. */
const readTasks = async (chapter: string, member: string) =>
  tasksSchema.parse(
    await (
      await ask(`/api/c/${chapter}/tasks`, 'GET', undefined, {
        'X-Expected-Member': member,
      })
    ).json(),
  );

export const readActivity = async (chapter: string, task: string, member: string) =>
  activitySchema.parse(
    await (
      await ask(`/api/c/${chapter}/tasks/${task}/activity`, 'GET', undefined, {
        'X-Expected-Member': member,
      })
    ).json(),
  ).activity;

const taskCollection = async (chapter: string, memberId: string) => ({
  memberId,
  data: await readTasks(chapter, memberId),
});

export function useMemberTasks(chapter: string, member: string) {
  const { state, guard } = useTabMember(chapter, member, taskCollection, undefined, true);
  const latest = useRef(0);
  const refresh = () => {
    const ticket = guard.ticket();
    if (!ticket) {
      if (guard.snapshot().kind === 'checking') guard.check();
      return;
    }
    const order = ++latest.current;
    void taskCollection(chapter, member).then(
      (answer) => {
        if (order === latest.current) ticket.update(answer);
      },
      (error: unknown) => {
        if (order === latest.current && ticket.current() && requiresAccessCheck(error))
          guard.deny(error);
      },
    );
  };
  const actions = { retry: guard.check, refresh };
  if (state.kind === 'ready') return { ...actions, state: 'ready' as const, data: state.data };
  return {
    ...actions,
    state: state.kind === 'checking' ? ('loading' as const) : ('refused' as const),
  };
}
