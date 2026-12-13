import type { CommentEntry, Task } from '@nucleate/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyQueuedCommentsToActivity, applyTaskMoveOptimistically } from './offline-overlays';
import {
  enqueueOfflineAction,
  ensureOfflineOwner,
  hasQueuedOfflineActions,
  OFFLINE_SYNCED_EVENT,
  readOfflineQueue,
  replayOfflineQueue,
  type OfflineAction,
  type OfflineReplayRunner,
} from './offline-queue';
import { clearOfflineData, OFFLINE_EVENT, OFFLINE_PREFIX } from './offline-shell';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

const openTask: Task = {
  id: 'task-1',
  title: 'Book a room',
  teamId: 'team-1',
  size: 'medium',
  due: '2026-12-20',
  why: 'Need a space.',
  done: 'Confirmed by email.',
  playbookId: null,
  state: 'open',
  example: false,
  yours: false,
  suggestedBy: null,
  holder: null,
  reviewer: null,
  givenBack: null,
  submission: null,
  sentBack: null,
  approved: null,
  asked: null,
  snoozedUntil: null,
};

const fakeComment: CommentEntry = {
  kind: 'comment',
  id: 'comment-99',
  by: { id: 'member-a', name: 'Nora Example', photo: null },
  body: 'Offline note',
  mentions: [],
  at: '2026-12-12T10:05:00.000Z',
  editedAt: null,
};

describe('offline-queue FIFO replay, scoping, and refusal rollback', () => {
  let storage: Storage;
  let win: EventTarget;

  beforeEach(() => {
    storage = createMemoryStorage();
    win = new EventTarget();
    vi.stubGlobal('localStorage', storage);
    vi.stubGlobal('window', win);
  });

  afterEach(() => {
    clearOfflineData();
    vi.unstubAllGlobals();
  });

  it('replays queued actions in strict FIFO order and clears each item on success', async () => {
    enqueueOfflineAction({
      kind: 'task-move',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      move: 'claim',
    });
    enqueueOfflineAction({
      kind: 'task-comment',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      body: 'First comment on the train.',
    });

    expect(hasQueuedOfflineActions('alpha', 'member-a')).toBe(true);
    expect(hasQueuedOfflineActions('alpha', 'member-b')).toBe(false);

    const order: string[] = [];
    const runner: OfflineReplayRunner = {
      moveTask: vi.fn((chapter, taskId, move, _payload, expectedMember) => {
        order.push(`move:${chapter}:${taskId}:${move}:${expectedMember}`);
        return Promise.resolve({
          ...openTask,
          state: 'in progress' as const,
          holder: { id: 'member-a', name: 'Nora Example', photo: null },
        });
      }),
      writeComment: vi.fn((chapter, taskId, body, _commentId, expectedMember) => {
        order.push(`comment:${chapter}:${taskId}:${body}:${expectedMember}`);
        return Promise.resolve(fakeComment);
      }),
    };

    const syncedEvents: Event[] = [];
    win.addEventListener(OFFLINE_SYNCED_EVENT, (event) => syncedEvents.push(event));

    const result = await replayOfflineQueue('alpha', 'member-a', runner);

    expect(result).toEqual({
      succeeded: 2,
      failures: [],
      remaining: 0,
      accessLost: false,
    });
    expect(order).toEqual([
      'move:alpha:task-1:claim:member-a',
      'comment:alpha:task-1:First comment on the train.:member-a',
    ]);
    expect(readOfflineQueue('alpha', 'member-a')).toEqual([]);
    expect(hasQueuedOfflineActions('alpha', 'member-a')).toBe(false);
    expect(syncedEvents).toHaveLength(1);
  });

  it('drops refused 409 actions with a plain-English reason and continues replaying remaining items', async () => {
    enqueueOfflineAction({
      kind: 'task-move',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      move: 'claim',
    });
    enqueueOfflineAction({
      kind: 'task-comment',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      body: 'Still leaving my notes.',
    });

    const runner: OfflineReplayRunner = {
      moveTask: vi.fn(() => Promise.resolve({ refused: 'gone' as const })),
      writeComment: vi.fn(() => Promise.resolve(fakeComment)),
    };

    const result = await replayOfflineQueue('alpha', 'member-a', runner);

    expect(result.succeeded).toBe(1);
    expect(result.remaining).toBe(0);
    expect(result.accessLost).toBe(false);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.action.taskTitle).toBe('Book a room');
    expect(result.failures[0]?.reason).toBe('Someone else took this task.');
    expect(readOfflineQueue('alpha', 'member-a')).toEqual([]);
  });

  it('wipes all offline cache and queue immediately on 401, 403, or 412 access loss during replay', async () => {
    for (const status of [401, 403, 412] as const) {
      clearOfflineData();
      ensureOfflineOwner('alpha', 'member-a');
      storage.setItem(`${OFFLINE_PREFIX}tasks:alpha:member-a`, '{}');
      enqueueOfflineAction({
        kind: 'task-move',
        chapter: 'alpha',
        memberId: 'member-a',
        memberName: 'Nora Example',
        memberPhoto: null,
        taskId: 'task-1',
        taskTitle: 'Book a room',
        move: 'claim',
      });
      enqueueOfflineAction({
        kind: 'task-comment',
        chapter: 'alpha',
        memberId: 'member-a',
        memberName: 'Nora Example',
        memberPhoto: null,
        taskId: 'task-1',
        taskTitle: 'Book a room',
        body: 'Should never replay after auth loss.',
      });

      const writeComment = vi.fn(() => Promise.resolve(fakeComment));
      const runner: OfflineReplayRunner = {
        moveTask: vi.fn(() => Promise.reject(Object.assign(new Error('auth'), { status }))),
        writeComment,
        statusOf: (error) => (error as { status?: number }).status,
        wasAnswered: () => true,
      };

      const result = await replayOfflineQueue('alpha', 'member-a', runner);
      expect(result.accessLost, `status ${status}`).toBe(true);
      expect(result.succeeded).toBe(0);
      expect(writeComment).not.toHaveBeenCalled();
      expect(readOfflineQueue('alpha', 'member-a')).toEqual([]);
      expect(storage.length).toBe(0);
    }
  });

  it('keeps remaining items in the queue when network drops mid-replay', async () => {
    const first: Omit<Extract<OfflineAction, { kind: 'task-move' }>, 'id' | 'createdAt'> = {
      kind: 'task-move',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      move: 'claim',
    };
    enqueueOfflineAction(first);
    enqueueOfflineAction({
      kind: 'task-comment',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      body: 'Second item stays queued.',
    });

    const runner: OfflineReplayRunner = {
      moveTask: vi.fn(() => Promise.resolve({ ...openTask, state: 'in progress' as const })),
      writeComment: vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
      wasAnswered: () => false,
    };

    const result = await replayOfflineQueue('alpha', 'member-a', runner);
    expect(result.succeeded).toBe(1);
    expect(result.failures).toEqual([]);
    expect(result.remaining).toBe(1);
    expect(result.accessLost).toBe(false);
    expect(readOfflineQueue('alpha', 'member-a')).toHaveLength(1);
    expect(readOfflineQueue('alpha', 'member-a')[0]?.kind).toBe('task-comment');
  });

  it('never replays member A actions under member B', async () => {
    enqueueOfflineAction({
      kind: 'task-move',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      move: 'claim',
    });

    const moveTask = vi.fn(() => Promise.resolve(openTask));
    const result = await replayOfflineQueue('alpha', 'member-b', {
      moveTask,
      writeComment: vi.fn(() => Promise.resolve(fakeComment)),
    });

    expect(moveTask).not.toHaveBeenCalled();
    expect(result).toEqual({ succeeded: 0, failures: [], remaining: 0, accessLost: false });
  });

  it('computes optimistic task state for claim, give-back, and submit without mutating input', () => {
    const actor = { id: 'member-a', name: 'Nora Example', photo: null };
    const claimed = applyTaskMoveOptimistically(openTask, 'claim', actor);
    expect(openTask.state).toBe('open');
    expect(claimed.state).toBe('in progress');
    expect(claimed.holder).toEqual(actor);

    const submitted = applyTaskMoveOptimistically(claimed, 'submit', actor, {
      note: 'Room reserved for Friday.',
      links: ['https://example.org/room'],
    });
    expect(submitted.state).toBe('in review');
    expect(submitted.submission?.note).toBe('Room reserved for Friday.');

    const givenBack = applyTaskMoveOptimistically(claimed, 'give-back', actor, {
      reason: 'Busy with exams.',
    });
    expect(givenBack.state).toBe('open');
    expect(givenBack.holder).toBeNull();
    expect(givenBack.givenBack).toEqual({ by: 'Nora Example', reason: 'Busy with exams.' });
  });

  it('deduplicates concurrent replay re-entry when item 1 drains and item 2 is refused (409)', async () => {
    enqueueOfflineAction({
      kind: 'task-comment',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      body: 'Item 1 succeeds.',
    });
    const item2 = enqueueOfflineAction({
      kind: 'task-move',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      move: 'claim',
    });

    const writeComment = vi.fn(() => Promise.resolve(fakeComment));
    const moveTask = vi.fn(() => Promise.resolve({ refused: 'gone' as const }));
    const runner: OfflineReplayRunner = { moveTask, writeComment };

    const reentrantCalls: Promise<Awaited<ReturnType<typeof replayOfflineQueue>>>[] = [];
    const onOfflineChange = () => {
      if (readOfflineQueue('alpha', 'member-a').length === 1) {
        reentrantCalls.push(replayOfflineQueue('alpha', 'member-a', runner));
      }
    };
    win.addEventListener(OFFLINE_EVENT, onOfflineChange);
    try {
      const result = await replayOfflineQueue('alpha', 'member-a', runner);
      expect(result).toEqual({
        succeeded: 1,
        failures: [{ action: item2, reason: 'Someone else took this task.' }],
        remaining: 0,
        accessLost: false,
      });
      expect(reentrantCalls).toHaveLength(1);
      await expect(reentrantCalls[0]).resolves.toEqual(result);
      expect(writeComment).toHaveBeenCalledTimes(1);
      expect(moveTask).toHaveBeenCalledTimes(1);
      expect(readOfflineQueue('alpha', 'member-a')).toEqual([]);
    } finally {
      win.removeEventListener(OFFLINE_EVENT, onOfflineChange);
    }
  });

  it('stops immediately with accessLost without touching a new member queue when owner changes mid-replay', async () => {
    enqueueOfflineAction({
      kind: 'task-move',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      move: 'claim',
    });
    enqueueOfflineAction({
      kind: 'task-comment',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      body: 'Should never replay after owner switch.',
    });

    let releaseMove!: () => void;
    const moveStarted = new Promise<void>((resolve) => {
      releaseMove = resolve;
    });
    let resolveMove!: (value: Task) => void;
    const movePending = new Promise<Task>((resolve) => {
      resolveMove = resolve;
    });

    const writeComment = vi.fn(() => Promise.resolve(fakeComment));
    const replayPromise = replayOfflineQueue('alpha', 'member-a', {
      moveTask: vi.fn(() => {
        releaseMove();
        return movePending;
      }),
      writeComment,
    });

    await moveStarted;
    // Member B signs in and enqueues an action while member A's replay request is in flight.
    ensureOfflineOwner('alpha', 'member-b');
    const memberBAction = enqueueOfflineAction({
      kind: 'task-comment',
      chapter: 'alpha',
      memberId: 'member-b',
      memberName: 'Carl Example',
      memberPhoto: null,
      taskId: 'task-2',
      taskTitle: 'Send invitations',
      body: 'Member B offline note.',
    });

    resolveMove({ ...openTask, state: 'in progress' });
    const result = await replayPromise;

    expect(result).toEqual({ succeeded: 0, failures: [], remaining: 0, accessLost: true });
    expect(writeComment).not.toHaveBeenCalled();
    expect(readOfflineQueue('alpha', 'member-b')).toEqual([memberBAction]);
  });

  it('preserves @mentions on offline-queued comments when overlaid onto activity', () => {
    const mentions = [{ id: 'member-b', name: 'Carl Example' }];
    enqueueOfflineAction({
      kind: 'task-comment',
      chapter: 'alpha',
      memberId: 'member-a',
      memberName: 'Nora Example',
      memberPhoto: null,
      taskId: 'task-1',
      taskTitle: 'Book a room',
      body: 'Looping in @[member-b].',
      mentions,
    });

    const overlaid = applyQueuedCommentsToActivity(
      [],
      'task-1',
      readOfflineQueue('alpha', 'member-a'),
    );
    expect(overlaid).toHaveLength(1);
    const first = overlaid[0];
    expect(first?.kind).toBe('comment');
    if (first?.kind === 'comment') {
      expect(first.mentions).toEqual(mentions);
      expect(first.body).toBe('Looping in @[member-b].');
    }
  });
});
