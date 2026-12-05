import { activitySchema, tasksSchema } from '@nucleate/shared';
import { useContext, useLayoutEffect, useRef } from 'react';
import { ask, ChapterCovered } from '../api';
import { useRecipient } from '../notifications/use-recipient';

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
  const { guard, state, refresh } = useRecipient(chapter, member, taskCollection);
  const covered = useContext(ChapterCovered);
  const previous = useRef(covered);
  useLayoutEffect(() => {
    const returned = previous.current && !covered;
    previous.current = covered;
    // The ordinary chapter retry restores the identity. This resource needs its own new rows.
    if (returned && !guard.ticket()) guard.check();
  }, [covered, guard]);
  const actions = { retry: guard.check, refresh };
  if (state.kind === 'ready') return { ...actions, state: 'ready' as const, data: state.data };
  if (state.kind === 'checking') return { ...actions, state: 'loading' as const };
  return {
    ...actions,
    state: 'refused' as const,
  };
}
