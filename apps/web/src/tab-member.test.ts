import { expect, it, vi } from 'vitest';
import { ask, memberChanged } from './api';
import { createTabMember, type MemberAnswer, type ReadMember } from './tab-member';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

async function refusal(status: number) {
  const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response(null, { status }));
  try {
    return await ask('/api/c/alpha/me').catch((error: unknown) => error);
  } finally {
    fetch.mockRestore();
  }
}

const owned = (data: string, memberId = 'ada') => ({ data, memberId });

function tab(chapter = 'alpha', mismatch?: (error: unknown) => void) {
  const reads: ReturnType<typeof deferred<MemberAnswer<string>>>[] = [];
  const read = vi.fn<ReadMember<string>>(() => {
    const next = deferred<MemberAnswer<string>>();
    reads.push(next);
    return next.promise;
  });
  const guard = createTabMember(chapter, 'ada', read, undefined, mismatch);
  return { guard, read, reads };
}

it('only the current authenticated chapter read can uncover the tab', async () => {
  const { guard, read, reads } = tab();
  expect(guard.snapshot()).toEqual({ kind: 'checking' });
  expect(guard.ticket()).toBeUndefined();
  guard.enter();
  expect(read).toHaveBeenCalledWith('alpha', 'ada', expect.any(Function));
  const current = read.mock.calls[0]?.[2];
  expect(current?.()).toBe(true);
  guard.leave();
  expect(current?.()).toBe(false);
  guard.check();
  expect(read).toHaveBeenCalledTimes(1);
  guard.enter();
  reads[0]?.resolve(owned('former private value'));
  await reads[0]?.promise;
  expect(guard.snapshot()).toEqual({ kind: 'checking' });
  reads[1]?.resolve(owned('replacement private value', 'ben'));
  await reads[1]?.promise;
  expect(guard.snapshot()).toEqual({ kind: 'changed' });
  expect(guard.ticket()).toBeUndefined();
});

it('a held receipt resumes with a fresh read started after it committed, only for its owner', async () => {
  const { guard, reads } = tab();
  guard.enter();
  reads[0]?.resolve(owned('before'));
  await reads[0]?.promise;
  const ticket = guard.ticket();
  expect(ticket?.current()).toBe(true);
  guard.leave();
  expect(guard.snapshot()).toEqual({ kind: 'checking' });
  guard.enter();
  const outcome = vi.fn();
  const resumed = ticket?.resume(outcome, true);
  expect(reads).toHaveLength(3);
  reads[1]?.resolve(owned('snapshot before commit'));
  await reads[1]?.promise;
  expect(outcome).not.toHaveBeenCalled();
  reads[2]?.resolve(owned('after commit'));
  await expect(resumed).resolves.toBe(true);
  expect(outcome).toHaveBeenCalledExactlyOnceWith(false, 'after commit');
  expect(ticket?.update(owned('old write answer'))).toBe(false);
  expect(guard.snapshot()).toEqual({ kind: 'ready', data: 'after commit' });
});

it.each(['switch', 'refusal', 'unmount'] as const)(
  'a %s cancels both waiting and still-in-flight work, even if the owner subsequently returns',
  async (ending) => {
    const { guard, reads } = tab();
    guard.enter();
    reads[0]?.resolve(owned('before'));
    await reads[0]?.promise;
    const ticket = guard.ticket();
    guard.leave();
    const outcome = vi.fn();
    const resumed = ticket?.resume(outcome);
    guard.enter();
    if (ending === 'switch') reads[1]?.resolve(owned('another member', 'ben'));
    if (ending === 'refusal') reads[1]?.reject(await refusal(401));
    if (ending === 'unmount') guard.stop();
    await expect(resumed).resolves.toBe(false);
    guard.enter();
    reads[2]?.resolve(owned('later visit'));
    await reads[2]?.promise;
    expect(await ticket?.resume(outcome)).toBe(false);
    expect(outcome).not.toHaveBeenCalled();
    expect(guard.ticket()?.current()).toBe(true);
  },
);

it('checks the returned owner of an in-visit update and cancels other tickets on a mismatch', async () => {
  const mismatch = vi.fn<(error: unknown) => void>();
  const { guard, reads } = tab('beta', mismatch);
  guard.enter();
  reads[0]?.resolve(owned('initial'));
  await reads[0]?.promise;
  const ticket = guard.ticket();
  expect(ticket?.update(owned('updated'))).toBe(true);
  const outcome = vi.fn();
  expect(await ticket?.resume(outcome)).toBe(true);
  expect(outcome).toHaveBeenCalledExactlyOnceWith(true, 'updated');
  expect(ticket?.update(owned('another member', 'ben'))).toBe(false);
  expect(mismatch).toHaveBeenCalledOnce();
  expect(memberChanged(mismatch.mock.calls[0]?.[0])).toBe(true);
  expect(guard.snapshot()).toEqual({ kind: 'changed' });
  expect(await ticket?.resume(outcome)).toBe(false);
});

it.each(['owner', 'replacement'] as const)(
  'a failed return check keeps outcomes covered until Retry identifies the %s',
  async (returning) => {
    const { guard, reads } = tab();
    guard.enter();
    reads[0]?.resolve(owned('private draft'));
    await reads[0]?.promise;
    const ticket = guard.ticket();
    guard.leave();
    const failed = vi.fn();
    const failedWhileAway = ticket?.resume(failed);
    guard.enter();
    const unavailable = await refusal(503);
    reads[1]?.reject(unavailable);
    await reads[1]?.promise.catch(() => undefined);
    expect(guard.snapshot()).toEqual({ kind: 'refused', error: unavailable });
    const saved = vi.fn();
    const committedAfterFailure = ticket?.resume(saved, true);
    expect(reads).toHaveLength(2);
    expect(failed).not.toHaveBeenCalled();
    expect(saved).not.toHaveBeenCalled();
    guard.check();
    const same = returning === 'owner';
    reads[2]?.resolve(owned('fresh after retry', same ? 'ada' : 'ben'));
    expect(await Promise.all([failedWhileAway, committedAfterFailure])).toEqual([same, same]);
    for (const deliver of [failed, saved]) {
      if (same) expect(deliver).toHaveBeenCalledExactlyOnceWith(false, 'fresh after retry');
      else expect(deliver).not.toHaveBeenCalled();
    }
  },
);

it('a sibling’s definitive refusal covers late reads and commits without starting another GET', async () => {
  const { guard, reads, read } = tab();
  guard.enter();
  reads[0]?.resolve(owned('before'));
  await reads[0]?.promise;
  const pending = guard.ticket();
  guard.check();
  const error = await refusal(401);
  guard.deny(error);
  expect(guard.snapshot()).toEqual({ kind: 'refused', error });
  expect(read).toHaveBeenCalledTimes(2);
  reads[1]?.resolve(owned('old success'));
  await reads[1]?.promise;
  expect(guard.snapshot()).toEqual({ kind: 'refused', error });
  await expect(pending?.resume(vi.fn())).resolves.toBe(false);
});

it('reports a verification refusal only for the current visit', async () => {
  const first = deferred<MemberAnswer<string>>();
  const second = deferred<MemberAnswer<string>>();
  const read = vi
    .fn<ReadMember<string>>()
    .mockReturnValueOnce(first.promise)
    .mockReturnValueOnce(second.promise);
  const report = vi.fn();
  const guard = createTabMember('alpha', 'ada', read, undefined, report);
  guard.enter();
  guard.check();
  const error = await refusal(404);
  first.reject(error);
  await first.promise.catch(() => undefined);
  expect(report).not.toHaveBeenCalled();
  second.reject(error);
  await second.promise.catch(() => undefined);
  expect(report).toHaveBeenCalledExactlyOnceWith(error, expect.any(Function));
});

it('shares the physical visit during immediate effect replay and retires it on session checks or leaving', async () => {
  const { guard, read } = tab();
  guard.enter();
  const first = read.mock.calls[0]?.[2];
  guard.stop();
  expect(first?.()).toBe(false);
  guard.enter();
  expect(read.mock.calls[1]?.[2]).toBe(first);
  await Promise.resolve();
  expect(first?.()).toBe(true);
  guard.check();
  const rechecked = read.mock.calls[2]?.[2];
  expect(rechecked).not.toBe(first);
  expect(first?.()).toBe(false);
  expect(rechecked?.()).toBe(true);
  guard.leave();
  guard.enter();
  const returned = read.mock.calls[3]?.[2];
  expect(returned).not.toBe(rechecked);
  expect(rechecked?.()).toBe(false);
  guard.stop();
  await Promise.resolve();
  guard.enter();
  expect(read.mock.calls[4]?.[2]).not.toBe(returned);
  expect(returned?.()).toBe(false);
});

it('rechecks a write in the same visit using a fresh read through a retry', async () => {
  const { guard, read, reads } = tab();
  guard.enter();
  reads[0]?.resolve(owned('task'));
  await reads[0]?.promise;
  const original = guard.currentVisit();
  const issued = guard.ticket();
  guard.recheck();
  expect(guard.snapshot()).toEqual({ kind: 'checking' });
  expect(original()).toBe(true);
  expect(read.mock.calls[1]?.[2]).not.toBe(read.mock.calls[0]?.[2]);
  const feedback = vi.fn();
  const pending = issued?.resume(feedback);
  const unavailable = await refusal(503);
  reads[1]?.reject(unavailable);
  await reads[1]?.promise.catch(() => undefined);
  expect(feedback).not.toHaveBeenCalled();
  guard.recheck();
  reads[2]?.resolve(owned('verified task'));
  await expect(pending).resolves.toBe(true);
  expect(original()).toBe(true);
  expect(feedback).toHaveBeenCalledExactlyOnceWith(false, 'verified task');
});

it('keeps retry available until a current background verification answers', async () => {
  const { guard, reads } = tab();
  guard.enter();
  const unavailable = await refusal(503);
  reads[0]?.reject(unavailable);
  await reads[0]?.promise.catch(() => undefined);
  const recovery = guard.snapshot();
  expect(recovery).toEqual({ kind: 'refused', error: unavailable });
  guard.refreshRefused();
  expect(guard.snapshot()).toBe(recovery);
  guard.refreshRefused();
  reads[1]?.resolve(owned('old response'));
  await reads[1]?.promise;
  expect(guard.snapshot()).toBe(recovery);
  reads[2]?.resolve(owned('current response'));
  await reads[2]?.promise;
  expect(guard.snapshot()).toEqual({ kind: 'ready', data: 'current response' });
});

it('an explicit retry may use a newer read in the same tab visit but never a later visit', async () => {
  const { guard, reads } = tab();
  guard.enter();
  const same = guard.verifyNow();
  guard.check();
  reads[2]?.resolve(owned('verified after refresh'));
  await expect(same).resolves.toBe(true);

  const crossed = guard.verifyNow();
  guard.leave();
  guard.enter();
  reads[4]?.resolve(owned('a later visit'));
  await expect(crossed).resolves.toBe(false);
});
