import type { Submit, Task, TaskMove, TaskRefused } from '@nucleate/shared';
import { describe, expect, it, vi } from 'vitest';
import { applyTaskMoveOptimistically } from '../pwa/offline-overlays';
import {
  canQueueFollowUp,
  createTaskMoveRunner,
  type TaskMoveEnv,
  type TaskMovePayload,
} from './task-move';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

const actor = { id: 'member-1', name: 'Ada Demo', photo: null };

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-1',
    title: 'Prepare welcome signs',
    why: 'Guests need directions',
    done: 'Signs posted at the entrance',
    teamId: 'team-1',
    size: 'medium',
    due: null,
    playbookId: null,
    state: 'open',
    example: false,
    suggestedBy: null,
    yours: false,
    holder: null,
    reviewer: null,
    givenBack: null,
    sentBack: null,
    submission: null,
    approved: null,
    asked: null,
    snoozedUntil: null,
    ...overrides,
  };
}

const submissionPayload: Submit = {
  note: 'Printed and hung the signs.',
  links: ['https://example.com/signs'],
};

function setup(overrides: Partial<TaskMoveEnv> = {}) {
  const openTask = makeTask();
  let currentTask = openTask;
  let offline = false;
  const requests: {
    taskId: string;
    way: TaskMove;
    asked: TaskMovePayload | undefined;
    reply: ReturnType<typeof deferred<Task | TaskRefused>>;
  }[] = [];
  const optimisticCalls: { next: Task | undefined; confirmed: boolean | undefined }[] = [];
  const toasts: string[] = [];
  const offlineQueued: { base: Task; way: TaskMove; asked: TaskMovePayload | undefined }[] = [];
  const onChanged = vi.fn();
  const refusedWrite = vi.fn<(error: unknown) => boolean | Promise<boolean>>(() => false);

  const env: TaskMoveEnv = {
    get task() {
      return currentTask;
    },
    isOffline: () => offline,
    applyOptimistic: (base, way, asked) => applyTaskMoveOptimistically(base, way, actor, asked),
    sendMove: (taskId, way, asked) => {
      const reply = deferred<Task | TaskRefused>();
      requests.push({ taskId, way, asked, reply });
      return reply.promise;
    },
    queueOffline: (base, way, asked) => {
      offlineQueued.push({ base, way, asked });
      toasts.push('Queued offline.');
      onChanged();
    },
    refusedWrite,
    onOptimistic: (next, confirmed) => {
      optimisticCalls.push({ next, confirmed });
      if (next) currentTask = next;
    },
    onChanged,
    showToast: (message) => {
      toasts.push(message);
    },
    refusalText: (refused) => `refused:${refused}`,
    notAllowedText: 'It changed meanwhile. Check it.',
    notMovedText: 'Not moved.',
    noAnswerText: 'No answer.',
    isNotAllowed: (error) => error === 'not-allowed',
    wasAnswered: (error) => error !== 'network',
    ...overrides,
  };

  const runner = createTaskMoveRunner(() => env);
  return {
    openTask,
    runner,
    requests,
    optimisticCalls,
    toasts,
    offlineQueued,
    onChanged,
    refusedWrite: env.refusedWrite,
    setOffline: (value: boolean) => {
      offline = value;
    },
  };
}

async function flushMicrotasks() {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

describe('createTaskMoveRunner follow-up move queueing', () => {
  it('chains submit right after an in-flight claim resolves using the server-confirmed task', async () => {
    const { openTask, runner, requests, optimisticCalls, toasts, onChanged } = setup();

    runner.move('claim', 'Claimed.');
    expect(requests).toHaveLength(1);
    expect(requests[0]?.way).toBe('claim');
    expect(runner.snapshot().moving).toBe('claim');

    // Member fills the optimistically mounted hand-in form and submits before POST /claim answers.
    runner.move('submit', 'Sent for review.', submissionPayload);
    expect(requests).toHaveLength(1);
    expect(runner.snapshot().moving).toBe('submit');

    const claimedFromServer = makeTask({
      state: 'in progress',
      holder: actor,
      reviewer: { id: 'lead-1', name: 'Carl Demo', photo: null },
    });
    requests[0]?.reply.resolve(claimedFromServer);
    await flushMicrotasks();

    // Confirmed claim promoted first, then optimistic submit built on the server-confirmed task.
    expect(requests).toHaveLength(2);
    expect(requests[1]?.way).toBe('submit');
    expect(requests[1]?.asked).toEqual(submissionPayload);
    expect(runner.snapshot().moving).toBe('submit');
    expect(toasts).toEqual(['Claimed.']);
    expect(onChanged).not.toHaveBeenCalled();

    expect(optimisticCalls).toHaveLength(3);
    expect(optimisticCalls[0]?.confirmed).toBe(false);
    expect(optimisticCalls[0]?.next?.state).toBe('in progress');
    expect(optimisticCalls[0]?.next?.holder).toEqual(actor);
    expect(optimisticCalls[1]).toEqual({ next: claimedFromServer, confirmed: true });
    expect(optimisticCalls[2]?.confirmed).toBe(false);
    expect(optimisticCalls[2]?.next?.state).toBe('in review');
    expect(optimisticCalls[2]?.next?.holder).toEqual(actor);
    expect(optimisticCalls[2]?.next?.reviewer).toEqual(claimedFromServer.reviewer);
    expect(optimisticCalls[2]?.next?.submission?.note).toBe(submissionPayload.note);
    expect(optimisticCalls[2]?.next?.submission?.links).toEqual(submissionPayload.links);

    const submittedFromServer = makeTask({
      ...claimedFromServer,
      state: 'in review',
      submission: {
        ...submissionPayload,
        at: '2026-12-01T09:05:00.000Z',
        viaClaude: false,
      },
    });
    requests[1]?.reply.resolve(submittedFromServer);
    await flushMicrotasks();

    expect(runner.snapshot()).toEqual({ moving: undefined, refused: undefined });
    expect(toasts).toEqual(['Claimed.', 'Sent for review.']);
    expect(onChanged).toHaveBeenCalledOnce();
    expect(openTask.state).toBe('open');
  });

  it('blocks duplicate presses of the in-flight move and duplicate queued follow-up presses', async () => {
    const { runner, requests } = setup();

    runner.move('claim', 'Claimed.');
    runner.move('claim', 'Claimed.');
    runner.move('submit', 'Sent for review.', submissionPayload);
    runner.move('submit', 'Sent for review.', submissionPayload);
    runner.move('give-back', 'Given back.', { reason: 'Busy' });

    expect(requests).toHaveLength(1);
    expect(runner.snapshot().moving).toBe('submit');

    requests[0]?.reply.resolve(makeTask({ state: 'in progress', holder: actor }));
    await flushMicrotasks();

    expect(requests).toHaveLength(2);
    expect(requests[1]?.way).toBe('submit');

    // Duplicate press while submit is now on the wire is also blocked.
    runner.move('submit', 'Sent for review.', submissionPayload);
    expect(requests).toHaveLength(2);
  });

  it('discards the queued submit when the in-flight claim is refused by the server', async () => {
    const { runner, requests, optimisticCalls, onChanged } = setup();

    runner.move('claim', 'Claimed.');
    runner.move('submit', 'Sent for review.', submissionPayload);
    expect(runner.snapshot().moving).toBe('submit');

    requests[0]?.reply.resolve({ refused: 'gone' });
    await flushMicrotasks();

    expect(requests).toHaveLength(1);
    expect(optimisticCalls.at(-1)).toEqual({ next: undefined, confirmed: undefined });
    expect(runner.snapshot()).toEqual({
      moving: undefined,
      refused: { move: 'claim', said: 'refused:gone' },
    });
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('discards the queued submit when the in-flight claim fails or hits refusedWrite', async () => {
    const check = deferred<boolean>();
    const { runner, requests, optimisticCalls, onChanged, refusedWrite } = setup({
      refusedWrite: vi.fn(() => check.promise),
    });

    runner.move('claim', 'Claimed.');
    runner.move('submit', 'Sent for review.', submissionPayload);

    requests[0]?.reply.reject(new Error('412'));
    await flushMicrotasks();

    // Nothing can queue while refusedWrite verification is still settling.
    runner.move('give-back', 'Given back.', { reason: 'Busy' });
    expect(refusedWrite).toHaveBeenCalledOnce();
    expect(requests).toHaveLength(1);

    check.resolve(true);
    await flushMicrotasks();

    expect(requests).toHaveLength(1);
    expect(optimisticCalls.at(-1)).toEqual({ next: undefined, confirmed: undefined });
    expect(runner.snapshot()).toEqual({ moving: undefined, refused: undefined });
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('discards the queued submit when the in-flight claim rejects with a server error', async () => {
    const { runner, requests, optimisticCalls, toasts, onChanged } = setup();

    runner.move('claim', 'Claimed.');
    runner.move('submit', 'Sent for review.', submissionPayload);

    requests[0]?.reply.reject(new Error('500'));
    await flushMicrotasks();

    expect(requests).toHaveLength(1);
    expect(optimisticCalls.at(-1)).toEqual({ next: undefined, confirmed: undefined });
    expect(toasts).toEqual(['Not moved.']);
    expect(runner.snapshot()).toEqual({ moving: undefined, refused: undefined });
    expect(onChanged).not.toHaveBeenCalled();
  });

  it.each([
    ['assign', 'give-back', { member: 'member-2' }, { reason: 'Reassigning' }],
    ['assign', 'claim', { member: 'member-2' }, undefined],
    ['snooze', 'still-on-it', undefined, undefined],
  ] as const)(
    'ignores incompatible sibling move %s -> %s while the first move is in flight',
    async (first, second, firstPayload, secondPayload) => {
      expect(canQueueFollowUp(first, second)).toBe(false);
      const { runner, requests } = setup();

      runner.move(first, 'First.', firstPayload);
      expect(runner.snapshot().moving).toBe(first);

      runner.move(second, 'Second.', secondPayload);
      expect(requests).toHaveLength(1);
      expect(runner.snapshot().moving).toBe(first);

      requests[0]?.reply.resolve(makeTask({ state: 'in progress', holder: actor }));
      await flushMicrotasks();

      expect(requests).toHaveLength(1);
      expect(runner.snapshot()).toEqual({ moving: undefined, refused: undefined });
    },
  );

  it('skips queued follow-up and post-detach side effects when an in-flight move resolves after detach', async () => {
    const { runner, requests, optimisticCalls, toasts, onChanged } = setup();
    const listener = vi.fn();
    runner.subscribe(listener);

    runner.move('claim', 'Claimed.');
    runner.move('submit', 'Sent for review.', submissionPayload);
    const optimisticBeforeDetach = optimisticCalls.length;
    listener.mockClear();

    runner.detach();

    requests[0]?.reply.resolve(makeTask({ state: 'in progress', holder: actor }));
    await flushMicrotasks();

    expect(requests).toHaveLength(1);
    expect(optimisticCalls).toHaveLength(optimisticBeforeDetach);
    expect(toasts).toEqual([]);
    expect(onChanged).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();

    // If the same runner re-attaches (e.g. Activity becomes visible), moving reconciles cleanly.
    runner.attach();
    expect(runner.snapshot().moving).toBeUndefined();
  });

  it('skips post-detach side effects when an in-flight move rejects after detach', async () => {
    const { runner, requests, optimisticCalls, toasts, onChanged, refusedWrite } = setup();
    const listener = vi.fn();
    runner.subscribe(listener);

    runner.move('claim', 'Claimed.');
    const optimisticBeforeDetach = optimisticCalls.length;
    listener.mockClear();

    runner.detach();

    requests[0]?.reply.reject(new Error('500'));
    await flushMicrotasks();

    expect(refusedWrite).toHaveBeenCalledOnce();
    expect(optimisticCalls).toHaveLength(optimisticBeforeDetach);
    expect(toasts).toEqual([]);
    expect(onChanged).not.toHaveBeenCalled();
    expect(listener).not.toHaveBeenCalled();
  });

  it('queues the follow-up move offline if the device goes offline before claim resolves', async () => {
    const { runner, requests, offlineQueued, onChanged, setOffline } = setup();

    runner.move('claim', 'Claimed.');
    runner.move('submit', 'Sent for review.', submissionPayload);
    setOffline(true);

    const claimedFromServer = makeTask({ state: 'in progress', holder: actor });
    requests[0]?.reply.resolve(claimedFromServer);
    await flushMicrotasks();

    expect(requests).toHaveLength(1);
    expect(offlineQueued).toEqual([
      { base: claimedFromServer, way: 'submit', asked: submissionPayload },
    ]);
    expect(runner.snapshot().moving).toBeUndefined();
    expect(onChanged).toHaveBeenCalledOnce();
  });

  it('refreshes the committed claim if a chained submit fails with a server error', async () => {
    const { runner, requests, optimisticCalls, toasts, onChanged } = setup();

    runner.move('claim', 'Claimed.');
    runner.move('submit', 'Sent for review.', submissionPayload);

    const claimedFromServer = makeTask({ state: 'in progress', holder: actor });
    requests[0]?.reply.resolve(claimedFromServer);
    await flushMicrotasks();

    expect(requests).toHaveLength(2);
    requests[1]?.reply.reject(new Error('500'));
    await flushMicrotasks();

    expect(optimisticCalls.at(-1)).toEqual({ next: undefined, confirmed: undefined });
    expect(toasts).toEqual(['Claimed.', 'Not moved.']);
    expect(onChanged).toHaveBeenCalledOnce();
    expect(runner.snapshot()).toEqual({ moving: undefined, refused: undefined });
  });

  it('uses the refusedWrite bound to the visit that started the move even if env updates later', async () => {
    const firstVisitRefusedWrite = vi.fn(() => true);
    const secondVisitRefusedWrite = vi.fn(() => false);
    const openTask = makeTask();
    // Re-wrap with swappable refusedWrite to simulate a tab-return updating RecordWriteRefusal.
    let activeRefusedWrite: (error: unknown) => boolean | Promise<boolean> = firstVisitRefusedWrite;
    const reply = deferred<Task | TaskRefused>();
    const runner = createTaskMoveRunner(() => ({
      task: openTask,
      isOffline: () => false,
      applyOptimistic: (base, way, asked) => applyTaskMoveOptimistically(base, way, actor, asked),
      sendMove: () => reply.promise,
      queueOffline: vi.fn(),
      refusedWrite: activeRefusedWrite,
      onOptimistic: vi.fn(),
      onChanged: vi.fn(),
      showToast: vi.fn(),
      refusalText: (refused) => `refused:${refused}`,
      notAllowedText: 'It changed meanwhile. Check it.',
      notMovedText: 'Not moved.',
      noAnswerText: 'No answer.',
      isNotAllowed: () => false,
      wasAnswered: () => true,
    }));

    runner.move('submit', 'Sent for review.', submissionPayload);
    // Simulate a tab return creating a newer visit before the earlier write rejects.
    activeRefusedWrite = secondVisitRefusedWrite;

    reply.reject(new Error('412'));
    await flushMicrotasks();

    expect(firstVisitRefusedWrite).toHaveBeenCalledOnce();
    expect(secondVisitRefusedWrite).not.toHaveBeenCalled();
  });
});
