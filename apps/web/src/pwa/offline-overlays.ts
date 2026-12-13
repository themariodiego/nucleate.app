import type {
  ActivityEntry,
  Assign,
  GiveBack,
  SendBack,
  Submit,
  Task,
  TaskMove,
  Tasks,
} from '@nucleate/shared';
import type { OfflineAction } from './offline-queue';

/** Computes optimistic task state immediately without mutating `task`. */
export function applyTaskMoveOptimistically(
  task: Task,
  move: TaskMove,
  actor: { id: string; name: string; photo: string | null },
  payload?: GiveBack | Assign | Submit | SendBack,
): Task {
  if (move === 'claim') {
    return {
      ...task,
      state: 'in progress',
      holder: { id: actor.id, name: actor.name, photo: actor.photo },
      givenBack: null,
    };
  }
  if (move === 'give-back') {
    const reason = payload && 'reason' in payload ? (payload.reason ?? '') : '';
    return {
      ...task,
      state: 'open',
      holder: null,
      reviewer: null,
      givenBack: reason ? { by: actor.name, reason } : task.givenBack,
    };
  }
  if (move === 'submit' && payload && 'note' in payload && 'links' in payload) {
    return {
      ...task,
      state: 'in review',
      sentBack: null,
      submission: {
        note: payload.note,
        links: payload.links,
        at: new Date().toISOString(),
        viaClaude: false,
      },
    };
  }
  if (move === 'approve') {
    return { ...task, state: 'done' };
  }
  if (move === 'send-back' && payload && 'comment' in payload) {
    return {
      ...task,
      state: 'in progress',
      submission: null,
      sentBack: { by: actor.name, comment: payload.comment, at: new Date().toISOString() },
    };
  }
  if (move === 'still-on-it') {
    return { ...task, asked: null };
  }
  return task;
}

/** Overlays queued offline task moves onto a tasks payload in FIFO order. */
export function applyQueuedActionsToTasks(tasks: Tasks, queue: readonly OfflineAction[]): Tasks {
  const moves = queue.filter(
    (item): item is Extract<OfflineAction, { kind: 'task-move' }> => item.kind === 'task-move',
  );
  if (moves.length === 0) return tasks;
  let nextTasks = tasks.tasks;
  for (const action of moves) {
    nextTasks = nextTasks.map((task) =>
      task.id === action.taskId
        ? applyTaskMoveOptimistically(
            task,
            action.move,
            { id: action.memberId, name: action.memberName, photo: action.memberPhoto },
            action.payload,
          )
        : task,
    );
  }
  return { ...tasks, tasks: nextTasks };
}

/** Overlays queued offline comments onto a task's activity list in FIFO order, preserving mentions. */
export function applyQueuedCommentsToActivity(
  entries: readonly ActivityEntry[],
  taskId: string,
  queue: readonly OfflineAction[],
): ActivityEntry[] {
  const comments = queue.filter(
    (item): item is Extract<OfflineAction, { kind: 'task-comment' }> =>
      item.kind === 'task-comment' && item.taskId === taskId,
  );
  if (comments.length === 0) return [...entries];
  const next: ActivityEntry[] = [...entries];
  for (const action of comments) {
    if (action.commentId) {
      const idx = next.findIndex(
        (entry) => entry.kind === 'comment' && entry.id === action.commentId,
      );
      const existing = idx >= 0 ? next[idx] : undefined;
      if (existing?.kind === 'comment') {
        next[idx] = {
          ...existing,
          body: action.body,
          mentions: action.mentions ?? existing.mentions,
          editedAt: action.createdAt,
        };
      }
      continue;
    }
    next.push({
      kind: 'comment',
      id: `pending:${action.id}`,
      by: { id: action.memberId, name: action.memberName, photo: action.memberPhoto },
      body: action.body,
      mentions: action.mentions ?? [],
      at: action.createdAt,
      editedAt: null,
    });
  }
  return next;
}
