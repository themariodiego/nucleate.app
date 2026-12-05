import { createContext } from 'react';
import { memberChanged, responseStatus } from '../api';

/** Whether this notification visit suppresses a write's local feedback, after verifying if needed. */
export const RecordWriteRefusal = createContext<(error: unknown) => boolean | Promise<boolean>>(
  () => false,
);

export const notificationRead = 'notification-read';
const checks = new EventTarget();

export function recipientDenied(error: unknown) {
  const status = responseStatus(error);
  return status === 401 || status === 404 || memberChanged(error);
}

/** Deliver the authoritative refusal to each matching view without starting another read. */
export function denyRecipient(chapter: string, member: string, error: unknown) {
  if (!recipientDenied(error)) return false;
  checks.dispatchEvent(new CustomEvent(chapter + '/' + member, { detail: error }));
  return true;
}

export function onRecipientDenial(chapter: string, member: string, deny: (error: unknown) => void) {
  const key = chapter + '/' + member;
  const check = (event: Event) => {
    deny((event as CustomEvent<unknown>).detail);
  };
  checks.addEventListener(key, check);
  return () => {
    checks.removeEventListener(key, check);
  };
}
