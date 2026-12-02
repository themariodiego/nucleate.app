import { expect, it, vi } from 'vitest';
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

const owned = (data: string, memberId = 'ada') => ({ data, memberId });

function tab(chapter = 'alpha') {
  const reads: ReturnType<typeof deferred<MemberAnswer<string>>>[] = [];
  const read = vi.fn<ReadMember<string>>(() => {
    const next = deferred<MemberAnswer<string>>();
    reads.push(next);
    return next.promise;
  });
  const guard = createTabMember(chapter, 'ada', read);
  return { guard, read, reads };
}

it('only the current authenticated chapter read can uncover the tab', async () => {
  const { guard, read, reads } = tab();
  expect(guard.snapshot()).toEqual({ kind: 'checking' });
  expect(guard.ticket()).toBeUndefined();
  guard.enter();
  expect(read).toHaveBeenCalledWith('alpha', 'ada');
  guard.leave();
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
    if (ending === 'refusal') reads[1]?.reject(new Error('signed out'));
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
  const { guard, reads } = tab('beta');
  guard.enter();
  reads[0]?.resolve(owned('initial'));
  await reads[0]?.promise;
  const ticket = guard.ticket();
  expect(ticket?.update(owned('updated'))).toBe(true);
  const outcome = vi.fn();
  expect(await ticket?.resume(outcome)).toBe(true);
  expect(outcome).toHaveBeenCalledExactlyOnceWith(true, 'updated');
  expect(ticket?.update(owned('another member', 'ben'))).toBe(false);
  expect(guard.snapshot()).toEqual({ kind: 'changed' });
  expect(await ticket?.resume(outcome)).toBe(false);
});
