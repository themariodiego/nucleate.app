import { notificationOpenedSchema, type NotificationTarget } from '@nucleate/shared';

// A read is a write. Remounts of the same entry share the request even if Back is already in flight.
const reads = new Map<string, Promise<NotificationTarget>>();

/** The resolved record for this tab's entry. It stays accessible after the notice disappears. */
export function openedNotification(key: string): NotificationTarget | undefined {
  try {
    const stored = sessionStorage.getItem(key);
    if (stored) return notificationOpenedSchema.parse(JSON.parse(stored)).subject;
  } catch {
    // Storage may be unavailable, or left over from an older version.
  }
  return undefined;
}

/** Only success consumes this entry. A refusal leaves it available for an explicit retry. */
export function readNotificationOnce(key: string, read: () => Promise<NotificationTarget>) {
  const resolved = openedNotification(key);
  if (resolved) return Promise.resolve(resolved);
  const pending = reads.get(key);
  if (pending) return pending;
  const request = read().then(
    (subject) => {
      try {
        sessionStorage.setItem(key, JSON.stringify({ subject }));
        reads.delete(key);
      } catch {
        // If this tab cannot persist a receipt, keep the resolved request for in-page traversals.
      }
      return subject;
    },
    (error: unknown) => {
      reads.delete(key);
      throw error;
    },
  );
  reads.set(key, request);
  return request;
}
