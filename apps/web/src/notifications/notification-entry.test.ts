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
