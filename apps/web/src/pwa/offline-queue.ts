import type {
  Assign,
  CommentEntry,
  GiveBack,
  SendBack,
  Submit,
  Task,
  TaskMove,
  TaskRefused,
} from '@nucleate/shared';
import { api, memberChanged, responseStatus, wasAnswered } from '../api';
import { offlineWords } from '../text/offline';
import {
  clearOfflineData,
  notifyOfflineChange,
  OFFLINE_PREFIX,
  offlineGeneration,
} from './offline-shell';

export const OFFLINE_SYNCED_EVENT = 'nucleate-offline-synced';
const OWNER_KEY = `${OFFLINE_PREFIX}owner`;
const queueStorageKey = (chapter: string, memberId: string) =>
  `${OFFLINE_PREFIX}queue:${chapter}:${memberId}`;

const ownerToken = (chapter: string, memberId: string) => `${chapter}:${memberId}`;

/** Whether `(chapter, memberId)` is the active owner of stored offline data. */
export function isActiveOfflineOwner(chapter: string, memberId: string): boolean {
  try {
    return localStorage.getItem(OWNER_KEY) === ownerToken(chapter, memberId);
  } catch {
    return false;
  }
}

/** Binds offline storage to `(chapter, memberId)`, wiping any previous owner's data first. */
export function ensureOfflineOwner(chapter: string, memberId: string): boolean {
  const next = ownerToken(chapter, memberId);
  try {
    const current = localStorage.getItem(OWNER_KEY);
    if (current && current !== next) clearOfflineData();
    localStorage.setItem(OWNER_KEY, next);
    return true;
  } catch {
    return false;
  }
}

/** Whether `(chapter, memberId)` currently has queued offline mutations. */
export function hasQueuedOfflineActions(chapter: string, memberId: string): boolean {
  if (!isActiveOfflineOwner(chapter, memberId)) return false;
  try {
    return Boolean(localStorage.getItem(queueStorageKey(chapter, memberId)));
  } catch {
    return false;
  }
}

export type OfflineAction =
  | {
      id: string;
      kind: 'task-move';
      chapter: string;
      memberId: string;
      memberName: string;
      memberPhoto: string | null;
      taskId: string;
      taskTitle: string;
      move: TaskMove;
      payload?: GiveBack | Assign | Submit | SendBack | undefined;
      createdAt: string;
    }
  | {
      id: string;
      kind: 'task-comment';
      chapter: string;
      memberId: string;
      memberName: string;
      memberPhoto: string | null;
      taskId: string;
      taskTitle: string;
      body: string;
      mentions?: CommentEntry['mentions'] | undefined;
      commentId?: string | undefined;
      createdAt: string;
    };

export type NewOfflineAction =
  | (Omit<Extract<OfflineAction, { kind: 'task-move' }>, 'id' | 'createdAt'> & {
      id?: string | undefined;
      createdAt?: string | undefined;
    })
  | (Omit<Extract<OfflineAction, { kind: 'task-comment' }>, 'id' | 'createdAt'> & {
      id?: string | undefined;
      createdAt?: string | undefined;
    });

export interface OfflineReplayFailure {
  action: OfflineAction;
  reason: string;
}

export interface OfflineReplayResult {
  succeeded: number;
  failures: OfflineReplayFailure[];
  remaining: number;
  accessLost: boolean;
}

export interface OfflineReplayRunner {
  moveTask: (
    chapter: string,
    taskId: string,
    move: TaskMove,
    payload: GiveBack | Assign | Submit | SendBack | undefined,
    expectedMember: string,
  ) => Promise<Task | TaskRefused>;
  writeComment: (
    chapter: string,
    taskId: string,
    body: string,
    commentId: string | undefined,
    expectedMember: string,
  ) => Promise<CommentEntry | TaskRefused>;
  statusOf?: (error: unknown) => number | undefined;
  wasAnswered?: (error: unknown) => boolean;
  isMemberChanged?: (error: unknown) => boolean;
}

const defaultRunner: OfflineReplayRunner = {
  moveTask: api.moveTask,
  writeComment: api.writeComment,
  statusOf: responseStatus,
  wasAnswered,
  isMemberChanged: memberChanged,
};

const activeReplays = new Map<string, Promise<OfflineReplayResult>>();

function makeId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function writeQueue(chapter: string, memberId: string, queue: readonly OfflineAction[]): void {
  const key = queueStorageKey(chapter, memberId);
  try {
    if (queue.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(queue));
  } catch {
    // Storage may be unavailable.
  }
  notifyOfflineChange();
}

/** Reads queued offline actions in FIFO order for `(chapter, memberId)` alone. */
export function readOfflineQueue(chapter: string, memberId: string): OfflineAction[] {
  if (!isActiveOfflineOwner(chapter, memberId)) return [];
  try {
    const raw = localStorage.getItem(queueStorageKey(chapter, memberId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineAction =>
        Boolean(item) &&
        typeof item === 'object' &&
        (item as { chapter?: unknown }).chapter === chapter &&
        (item as { memberId?: unknown }).memberId === memberId &&
        typeof (item as { id?: unknown }).id === 'string',
    );
  } catch {
    return [];
  }
}

/** Enqueues one offline action in FIFO order for `(chapter, memberId)`. */
export function enqueueOfflineAction(input: NewOfflineAction): OfflineAction {
  ensureOfflineOwner(input.chapter, input.memberId);
  const entry: OfflineAction = {
    ...input,
    id: input.id ?? makeId(),
    createdAt: input.createdAt ?? new Date().toISOString(),
  };
  const current = readOfflineQueue(entry.chapter, entry.memberId);
  writeQueue(entry.chapter, entry.memberId, [...current, entry]);
  return entry;
}

function reasonForRefusal(refused: TaskRefused['refused']): string {
  const reasons = offlineWords.refusedReasons;
  if (refused === 'gone') return reasons.gone;
  if (refused === 'holdLimit') return reasons.holdLimit;
  if (refused === 'noMember') return reasons.noMember;
  if (refused === 'snoozed') return reasons.snoozed;
  return reasons.moved;
}

function dispatchSynced(chapter: string, memberId: string, result: OfflineReplayResult): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(OFFLINE_SYNCED_EVENT, { detail: { chapter, memberId, ...result } }),
  );
}

async function runReplay(
  chapter: string,
  memberId: string,
  initial: readonly OfflineAction[],
  runner: OfflineReplayRunner,
): Promise<OfflineReplayResult> {
  const statusOf = runner.statusOf ?? responseStatus;
  const answered = runner.wasAnswered ?? wasAnswered;
  const changed = runner.isMemberChanged ?? memberChanged;
  let succeeded = 0;
  const failures: OfflineReplayFailure[] = [];
  let accessLost = false;
  let remaining = [...initial];

  while (remaining.length > 0) {
    const gen = offlineGeneration();
    if (!isActiveOfflineOwner(chapter, memberId)) {
      accessLost = true;
      break;
    }
    const current = remaining[0];
    if (!current) break;
    try {
      const answer =
        current.kind === 'task-move'
          ? await runner.moveTask(chapter, current.taskId, current.move, current.payload, memberId)
          : await runner.writeComment(
              chapter,
              current.taskId,
              current.body,
              current.commentId,
              memberId,
            );
      if (offlineGeneration() !== gen || !isActiveOfflineOwner(chapter, memberId)) {
        accessLost = true;
        break;
      }
      remaining = readOfflineQueue(chapter, memberId).filter((item) => item.id !== current.id);
      writeQueue(chapter, memberId, remaining);
      if ('refused' in answer) {
        failures.push({ action: current, reason: reasonForRefusal(answer.refused) });
      } else {
        succeeded += 1;
      }
    } catch (error) {
      if (offlineGeneration() !== gen || !isActiveOfflineOwner(chapter, memberId)) {
        accessLost = true;
        break;
      }
      const status = statusOf(error);
      if (changed(error) || status === 401 || status === 403 || status === 412) {
        clearOfflineData();
        accessLost = true;
        break;
      }
      if (answered(error)) {
        remaining = readOfflineQueue(chapter, memberId).filter((item) => item.id !== current.id);
        writeQueue(chapter, memberId, remaining);
        failures.push({ action: current, reason: offlineWords.refusedReasons.generic });
        continue;
      }
      // Still offline or network dropped mid-replay: keep remaining items queued.
      break;
    }
  }

  const result: OfflineReplayResult = {
    succeeded,
    failures,
    remaining: accessLost ? 0 : readOfflineQueue(chapter, memberId).length,
    accessLost,
  };
  dispatchSynced(chapter, memberId, result);
  return result;
}

/**
 * Replays queued offline actions for `(chapter, memberId)` in strict FIFO order.
 * - Returns the existing in-flight promise if a replay is already running for `(chapter, memberId)`.
 * - Sends `X-Expected-Member` on every mutation so a member change is refused with 412.
 * - Guards every storage write with `offlineGeneration()` and owner checks so a concurrent sign-out
 *   or account switch can never be overwritten.
 * - Wipes all offline data immediately on 401/403/412 access loss.
 * - Removes refused 4xx/409 actions and returns plain-English failure explanations.
 * - Leaves remaining actions queued if the connection drops again mid-replay.
 */
export function replayOfflineQueue(
  chapter: string,
  memberId: string,
  runner: OfflineReplayRunner = defaultRunner,
): Promise<OfflineReplayResult> {
  const scope = `${chapter}:${memberId}`;
  const existing = activeReplays.get(scope);
  if (existing) return existing;
  const initial = readOfflineQueue(chapter, memberId);
  if (initial.length === 0) {
    return Promise.resolve({ succeeded: 0, failures: [], remaining: 0, accessLost: false });
  }
  const pending = runReplay(chapter, memberId, initial, runner).finally(() => {
    activeReplays.delete(scope);
  });
  activeReplays.set(scope, pending);
  return pending;
}

/** Subscribes a chapter view to refresh when offline replay completes for `(chapter, memberId)`. */
export function onOfflineSynced(chapter: string, memberId: string, onSync: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<{ chapter?: string; memberId?: string }>).detail;
    if (detail.chapter === chapter && detail.memberId === memberId) onSync();
  };
  window.addEventListener(OFFLINE_SYNCED_EVENT, handler);
  return () => {
    window.removeEventListener(OFFLINE_SYNCED_EVENT, handler);
  };
}
