import { ask } from '../api';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openedNotification, readNotificationOnce } from './notification-entry';

const guide = { kind: 'playbook', id: 'welcome' } as const;

beforeEach(() => {
  const kept = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => kept.get(key) ?? null,
    setItem: (key: string, value: string) => kept.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

it('shares an outstanding read and remembers its record for that entry alone', async () => {
  const read = vi.fn(() => Promise.resolve(guide));
  const first = readNotificationOnce('first', read);
  expect(readNotificationOnce('first', read)).toBe(first);
  await expect(first).resolves.toEqual(guide);
  expect(openedNotification('first')).toEqual(guide);
  await expect(readNotificationOnce('first', read)).resolves.toEqual(guide);
  expect(read).toHaveBeenCalledTimes(1);
  await readNotificationOnce('second', read);
  expect(read).toHaveBeenCalledTimes(2);
});

it('allows a retry after refusal and retains a successful read in memory if storage is unavailable', async () => {
  vi.stubGlobal('sessionStorage', undefined);
  const read = vi.fn(() => Promise.resolve(guide)).mockRejectedValueOnce(new Error('Unavailable'));
  await expect(readNotificationOnce('retry', read)).rejects.toThrow('Unavailable');
  await expect(readNotificationOnce('retry', read)).resolves.toEqual(guide);
  await expect(readNotificationOnce('retry', read)).resolves.toEqual(guide);
  expect(read).toHaveBeenCalledTimes(2);
});

function pendingGuide() {
  let resolve!: (value: typeof guide) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<typeof guide>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

it('revalidates a saved or outstanding receipt for a later visit before revealing the record', async () => {
  const { promise, resolve } = pendingGuide();
  const read = vi.fn(() => promise);
  const verify = vi
    .fn()
    .mockRejectedValue(new Error('The current recipient cannot see the notice'));
  const old = { current: () => true, verify };
  const next = { current: () => true, verify };
  const first = readNotificationOnce('old-grant', read, old);
  await Promise.resolve();
  expect(readNotificationOnce('old-grant', read, old)).toBe(first);
  const waiting = readNotificationOnce('old-grant', read, next);
  resolve(guide);
  await expect(first).resolves.toEqual(guide);
  await expect(waiting).rejects.toThrow('current recipient');
  await expect(readNotificationOnce('old-grant', read, next)).rejects.toThrow('current recipient');
  expect(read).toHaveBeenCalledTimes(1);
  expect(verify).toHaveBeenCalledTimes(2);
});

it('asks the verified later recipient again after the old session refused the open', async () => {
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(null, { status: 401 }));
  const expired = await ask('/api/session').catch((reason: unknown) => reason);
  fetch.mockRestore();
  const { promise, reject } = pendingGuide();
  const read = vi.fn().mockReturnValueOnce(promise).mockResolvedValue(guide);
  const verify = vi.fn().mockResolvedValue(undefined);
  const first = readNotificationOnce('old-refusal', read, { current: () => true, verify });
  await Promise.resolve();
  const later = readNotificationOnce('old-refusal', read, { current: () => true, verify });
  reject(expired);
  await expect(first).rejects.toBe(expired);
  await expect(later).resolves.toEqual(guide);
  expect(verify).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledTimes(2);
});
