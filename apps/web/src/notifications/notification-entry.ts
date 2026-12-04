import { notificationOpenedSchema, type NotificationTarget } from '@nucleate/shared';
import { recipientDenied } from './recipient-check';

// A read is a write. Remounts of the same entry share the request even if Back is already in flight.
interface Opening {
  result: Promise<NotificationTarget>;
  starting: boolean;
}
const reads = new Map<string, Opening>();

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
export function readNotificationOnce(
  key: string,
  read: () => Promise<NotificationTarget>,
  verify?: () => Promise<unknown>,
): Promise<NotificationTarget> {
  const resolved = openedNotification(key);
  const pending = reads.get(key);
  if (verify && (resolved || (pending && !pending.starting))) {
    // A later visit may share the write, but it cannot inherit the old visit's authorization.
    return verifiedReceipt(key, pending, read, verify);
  }
  if (resolved) return Promise.resolve(resolved);
  if (pending) return pending.result;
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
  // Consumers mounted together (including React's effect replay) share this very request.
  const opening = { result: request, starting: true };
  reads.set(key, opening);
  queueMicrotask(() => {
    opening.starting = false;
  });
  return request;
}

async function verifiedReceipt(
  key: string,
  pending: Opening | undefined,
  read: () => Promise<NotificationTarget>,
  verify: () => Promise<unknown>,
) {
  if (pending) {
    try {
      await pending.result;
    } catch (error) {
      // A previous session's refusal cannot settle a new session's open.
      if (!recipientDenied(error)) throw error;
    }
  }
  await verify();
  return readNotificationOnce(key, read);
}
