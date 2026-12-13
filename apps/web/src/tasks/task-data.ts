import { activitySchema, tasksSchema } from '@nucleate/shared';
import { useCallback } from 'react';
import { ask, requiresAccessCheck, wasAnswered } from '../api';
import {
  readOfflineTaskActivity,
  readOfflineTasks,
  saveOfflineTaskActivity,
  saveOfflineTasks,
} from '../pwa/offline-cache';
import { applyQueuedActionsToTasks, applyQueuedCommentsToActivity } from '../pwa/offline-overlays';
import { readOfflineQueue } from '../pwa/offline-queue';
import { clearOfflineData, isDeviceOffline, offlineGeneration } from '../pwa/offline-shell';
import { useMemberRows } from '../use-member-rows';

/** The store checks this member inside the same transaction that selects the visible rows. */
export const readTasks = async (chapter: string, member: string, signal?: AbortSignal) => {
  const gen = offlineGeneration();
  try {
    const data = tasksSchema.parse(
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
    if (offlineGeneration() === gen) saveOfflineTasks(chapter, member, data);
    return applyQueuedActionsToTasks(data, readOfflineQueue(chapter, member));
  } catch (error) {
    if (signal?.aborted) throw error;
    if (requiresAccessCheck(error)) {
      if (offlineGeneration() === gen) clearOfflineData();
      throw error;
    }
    if (isDeviceOffline() && !wasAnswered(error)) {
      const cached = readOfflineTasks(chapter, member);
      if (cached) return cached;
    }
    throw error;
  }
};

export const readActivity = async (chapter: string, task: string, member: string) => {
  const gen = offlineGeneration();
  try {
    const entries = activitySchema.parse(
      await (
        await ask(`/api/c/${chapter}/tasks/${task}/activity`, 'GET', undefined, {
          'X-Expected-Member': member,
        })
      ).json(),
    ).activity;
    if (offlineGeneration() === gen) saveOfflineTaskActivity(chapter, member, task, entries);
    return applyQueuedCommentsToActivity(entries, task, readOfflineQueue(chapter, member));
  } catch (error) {
    if (requiresAccessCheck(error)) {
      if (offlineGeneration() === gen) clearOfflineData();
      throw error;
    }
    if (isDeviceOffline() && !wasAnswered(error)) {
      const cached = readOfflineTaskActivity(chapter, member, task);
      if (cached) return cached;
    }
    throw error;
  }
};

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
