import type { ActivityEntry, Playbook, Tasks } from '@nucleate/shared';
import {
  applyQueuedActionsToTasks,
  applyQueuedCommentsToActivity,
  ensureOfflineOwner,
  isActiveOfflineOwner,
  readOfflineQueue,
} from './offline-queue';
import { OFFLINE_PREFIX } from './offline-shell';

export {
  readOfflineMe,
  readOfflineSession,
  saveOfflineMe,
  saveOfflineSession,
} from './offline-boot';

const MAX_CACHED_ACTIVITY_TASKS = 20;

const tasksKey = (chapter: string, memberId: string) =>
  `${OFFLINE_PREFIX}tasks:${chapter}:${memberId}`;
const activityPrefix = (chapter: string, memberId: string) =>
  `${OFFLINE_PREFIX}activity:${chapter}:${memberId}:`;
const activityKey = (chapter: string, memberId: string, taskId: string) =>
  `${activityPrefix(chapter, memberId)}${taskId}`;
const playbooksKey = (chapter: string, memberId: string) =>
  `${OFFLINE_PREFIX}playbooks:${chapter}:${memberId}`;
const openedPlaybookPrefix = (chapter: string, memberId: string) =>
  `${OFFLINE_PREFIX}playbook:${chapter}:${memberId}:`;
const openedPlaybookKey = (chapter: string, memberId: string, guideId: string) =>
  `${openedPlaybookPrefix(chapter, memberId)}${guideId}`;

function safeWrite(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be full or unavailable.
  }
}

function safeRead(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

/** Caches the chapter's visited board and tasks list scoped strictly to `(chapter, memberId)`. */
export function saveOfflineTasks(chapter: string, memberId: string, tasks: Tasks): void {
  if (!ensureOfflineOwner(chapter, memberId)) return;
  safeWrite(tasksKey(chapter, memberId), tasks);
}

/** Reads cached tasks for `(chapter, memberId)` with any pending offline moves overlaid. */
export function readOfflineTasks(chapter: string, memberId: string): Tasks | null {
  if (!isActiveOfflineOwner(chapter, memberId)) return null;
  const cached = safeRead(tasksKey(chapter, memberId)) as Tasks | null;
  if (!cached || !Array.isArray(cached.tasks)) return null;
  return applyQueuedActionsToTasks(cached, readOfflineQueue(chapter, memberId));
}

/** Caches an opened task's activity entries scoped to `(chapter, memberId, taskId)`. */
export function saveOfflineTaskActivity(
  chapter: string,
  memberId: string,
  taskId: string,
  entries: readonly ActivityEntry[],
): void {
  if (!ensureOfflineOwner(chapter, memberId)) return;
  try {
    const prefix = activityPrefix(chapter, memberId);
    const existing: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix)) existing.push(key);
    }
    const target = activityKey(chapter, memberId, taskId);
    if (!existing.includes(target) && existing.length >= MAX_CACHED_ACTIVITY_TASKS) {
      const oldest = existing[0];
      if (oldest) localStorage.removeItem(oldest);
    }
    localStorage.setItem(target, JSON.stringify(entries));
  } catch {
    // Storage may be full or unavailable.
  }
}

/** Reads cached task activity with any pending offline comments appended. */
export function readOfflineTaskActivity(
  chapter: string,
  memberId: string,
  taskId: string,
): ActivityEntry[] | null {
  if (!isActiveOfflineOwner(chapter, memberId)) return null;
  const cached = safeRead(activityKey(chapter, memberId, taskId)) as ActivityEntry[] | null;
  const queue = readOfflineQueue(chapter, memberId);
  if (Array.isArray(cached)) {
    return applyQueuedCommentsToActivity(cached, taskId, queue);
  }
  const tasks = safeRead(tasksKey(chapter, memberId)) as Tasks | null;
  if (tasks?.tasks.some((task) => task.id === taskId)) {
    return applyQueuedCommentsToActivity([], taskId, queue);
  }
  return null;
}

/** Caches the visited chapter playbook library scoped to `(chapter, memberId)`. */
export function saveOfflinePlaybooks(
  chapter: string,
  memberId: string,
  guides: readonly Playbook[],
): void {
  if (!ensureOfflineOwner(chapter, memberId)) return;
  safeWrite(playbooksKey(chapter, memberId), guides);
}

/** Caches a specifically opened playbook scoped to `(chapter, memberId, guide.id)`. */
export function saveOpenedPlaybook(chapter: string, memberId: string, guide: Playbook): void {
  if (!ensureOfflineOwner(chapter, memberId)) return;
  safeWrite(openedPlaybookKey(chapter, memberId, guide.id), guide);
}

/** Reads cached playbooks (library plus any individually opened playbooks) for `(chapter, memberId)`. */
export function readOfflinePlaybooks(chapter: string, memberId: string): Playbook[] | null {
  if (!isActiveOfflineOwner(chapter, memberId)) return null;
  const list = safeRead(playbooksKey(chapter, memberId)) as Playbook[] | null;
  const merged = new Map<string, Playbook>();
  if (Array.isArray(list)) {
    for (const guide of list) merged.set(guide.id, guide);
  }
  try {
    const prefix = openedPlaybookPrefix(chapter, memberId);
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      const opened = safeRead(key) as Playbook | null;
      if (opened?.id) merged.set(opened.id, opened);
    }
  } catch {
    // Storage may be unavailable.
  }
  return merged.size > 0 || Array.isArray(list) ? Array.from(merged.values()) : null;
}
