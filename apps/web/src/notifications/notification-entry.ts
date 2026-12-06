import { notificationOpenedSchema, type NotificationTarget } from '@nucleate/shared';
import { recipientDenied } from './recipient-check';

// Existing bell entries identify a publication by its shared route; the record loads its own kind.
export type RecordTarget = NotificationTarget | { kind: 'publication'; id: string };

// A read is a write. Remounts of the same entry share the request even if Back is already in flight.
type Read = () => Promise<NotificationTarget>;
interface Access {
  current: () => boolean;
  verify: () => Promise<unknown>;
}
const reads = new Map<
  string,
  { result: Promise<NotificationTarget>; visit?: Access['current'] | undefined }
>();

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
  read: Read,
  access?: Access,
): Promise<NotificationTarget> {
  const pending = reads.get(key);
  if (access && (openedNotification(key) || (pending && pending.visit !== access.current))) {
    // A later visit may share the write, but it cannot inherit the old visit's authorization.
    return verifiedReceipt(key, pending?.result, read, access);
  }
  return readOrStart(key, read, access?.current);
}

function readOrStart(key: string, read: Read, visit?: Access['current']) {
  const resolved = openedNotification(key);
  if (resolved) return Promise.resolve(resolved);
  const pending = reads.get(key);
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
  reads.set(key, { result: request, visit });
  return request;
}

async function verifiedReceipt(
  key: string,
  pending: Promise<NotificationTarget> | undefined,
  read: Read,
  access: Access,
) {
  if (pending) {
    try {
      await pending;
    } catch (error) {
      // A previous session's refusal cannot settle a new session's open.
      if (!recipientDenied(error)) {
        // Even a missing item verified by the former visit says nothing about this recipient.
        await access.verify();
        throw error;
      }
    }
  }
  await access.verify();
  return readOrStart(key, read, access.current);
}
