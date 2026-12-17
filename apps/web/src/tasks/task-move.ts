import type {
  Assign,
  GiveBack,
  SendBack,
  Submit,
  Task,
  TaskMove,
  TaskRefused,
} from '@nucleate/shared';

export type TaskMovePayload = GiveBack | Assign | Submit | SendBack;

export interface TaskMoveRequest {
  way: TaskMove;
  said: string;
  asked?: TaskMovePayload | undefined;
  holder: string;
}

export interface TaskMoveState {
  moving: TaskMove | undefined;
  refused: { move: TaskMove; said: string } | undefined;
}

export interface TaskMoveEnv {
  task: Task;
  isOffline: () => boolean;
  applyOptimistic: (base: Task, way: TaskMove, asked?: TaskMovePayload) => Task;
  sendMove: (taskId: string, way: TaskMove, asked?: TaskMovePayload) => Promise<Task | TaskRefused>;
  queueOffline: (base: Task, way: TaskMove, asked?: TaskMovePayload) => void;
  refusedWrite: (error: unknown) => boolean | Promise<boolean>;
  onOptimistic?: ((next: Task | undefined, confirmed?: boolean) => void) | undefined;
  onChanged: () => void;
  showToast: (message: string) => void;
  refusalText: (refused: TaskRefused['refused'], way: TaskMove, holder: string) => string;
  notAllowedText: string;
  notMovedText: string;
  noAnswerText: string;
  isNotAllowed: (error: unknown) => boolean;
  wasAnswered: (error: unknown) => boolean;
}

const followUps: Partial<Record<TaskMove, readonly TaskMove[]>> = {
  claim: ['submit', 'give-back'],
  'give-back': ['claim', 'assign'],
  'send-back': ['give-back', 'assign'],
  'still-on-it': ['submit', 'give-back'],
};

/** Only queue a follow-up when the in-flight move optimistically transitions into its controls. */
export function canQueueFollowUp(inFlight: TaskMove, next: TaskMove): boolean {
  return followUps[inFlight]?.includes(next) ?? false;
}

/**
 * Runs task moves one at a time on the wire while letting a valid follow-up move (such as `submit`
 * or `give-back` after an optimistic `claim`) queue once instead of being dropped. Duplicate
 * presses, incompatible sibling actions, and presses once a follow-up is already queued are
 * ignored, and any refusal, error, or unmount discards the queued follow-up.
 */
export function createTaskMoveRunner(readEnv: () => TaskMoveEnv) {
  let active = true;
  let inFlight: TaskMove | undefined;
  let settling = false;
  let queued: TaskMoveRequest | undefined;
  let state: TaskMoveState = { moving: undefined, refused: undefined };
  const listeners = new Set<() => void>();

  const emit = (next: TaskMoveState) => {
    if (state.moving === next.moving && state.refused === next.refused) return;
    state = next;
    for (const listener of listeners) listener();
  };

  const startMove = (request: TaskMoveRequest, base: Task, chained: boolean) => {
    const env = readEnv();
    const { way, said, asked, holder } = request;
    const optimisticNext = env.applyOptimistic(base, way, asked);
    const offline = env.isOffline();
    env.onOptimistic?.(optimisticNext, offline);
    if (offline) {
      inFlight = undefined;
      queued = undefined;
      emit({ moving: undefined, refused: undefined });
      env.queueOffline(base, way, asked);
      return;
    }
    inFlight = way;
    emit({ moving: way, refused: undefined });
    void env.sendMove(base.id, way, asked).then(
      (answer) => {
        if (!active) {
          inFlight = undefined;
          queued = undefined;
          return;
        }
        if ('refused' in answer) {
          inFlight = undefined;
          queued = undefined;
          env.onOptimistic?.(undefined);
          emit({
            moving: undefined,
            refused: { move: way, said: env.refusalText(answer.refused, way, holder) },
          });
          env.onChanged();
          return;
        }
        const next = queued;
        inFlight = undefined;
        queued = undefined;
        env.onOptimistic?.(answer, true);
        env.showToast(said);
        if (next) {
          startMove(next, answer, true);
          return;
        }
        emit({ moving: undefined, refused: undefined });
        env.onChanged();
      },
      async (error: unknown) => {
        settling = true;
        queued = undefined;
        try {
          const handled = await env.refusedWrite(error);
          if (!active) return;
          if (handled) {
            env.onOptimistic?.(undefined);
            return;
          }
          if (!env.wasAnswered(error) && env.isOffline()) {
            env.onOptimistic?.(optimisticNext, true);
            env.queueOffline(base, way, asked);
            return;
          }
          env.onOptimistic?.(undefined);
          // Not theirs to move any more, or not their role's: the task is shown as it is now.
          if (env.isNotAllowed(error)) {
            emit({ moving: undefined, refused: { move: way, said: env.notAllowedText } });
            env.onChanged();
            return;
          }
          env.showToast(env.wasAnswered(error) ? env.notMovedText : env.noAnswerText);
          if (chained) env.onChanged();
        } finally {
          inFlight = undefined;
          settling = false;
          if (active && state.moving !== undefined) {
            emit({ moving: undefined, refused: state.refused });
          }
        }
      },
    );
  };

  return {
    snapshot: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    attach: () => {
      active = true;
      if (queued === undefined && state.moving !== inFlight) {
        emit({ moving: inFlight, refused: state.refused });
      }
    },
    detach: () => {
      active = false;
      queued = undefined;
    },
    move: (way: TaskMove, said: string, asked?: TaskMovePayload, holder = '') => {
      if (inFlight !== undefined) {
        if (settling || queued !== undefined || !canQueueFollowUp(inFlight, way)) return;
        queued = { way, said, asked, holder };
        emit({ moving: way, refused: undefined });
        return;
      }
      startMove({ way, said, asked, holder }, readEnv().task, false);
    },
  };
}
