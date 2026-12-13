import { activitySchema, tasksSchema } from '@nucleate/shared';
import { useCallback } from 'react';
import { ask } from '../api';
import { useMemberRows } from '../use-member-rows';

/** The store checks this member inside the same transaction that selects the visible rows. */
export const readTasks = async (chapter: string, member: string, signal?: AbortSignal) =>
  tasksSchema.parse(
    await (
      await ask(
        `/api/c/${chapter}/tasks`,
        'GET',
        undefined,
        { 'X-Expected-Member': member },
        signal,
      )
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

export function useMemberTasks(chapter: string, member: string, beforeCover?: () => void) {
  return useMemberRows(chapter, member, readTasks, true, beforeCover);
}

export function useTaskActivity(chapter: string, member: string, task: string) {
  const read = useCallback(
    (slug: string, actor: string) => readActivity(slug, task, actor),
    [task],
  );
  return useMemberRows(chapter, member, read, false);
}
