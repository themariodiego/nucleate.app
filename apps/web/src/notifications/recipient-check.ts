import { createContext } from 'react';
import { api, differentMember, memberChanged, requiresAccessCheck, responseStatus } from '../api';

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
  broadcast(chapter, member, error);
  return true;
}

function broadcast(chapter: string, member: string, error: unknown) {
  checks.dispatchEvent(new CustomEvent(chapter + '/' + member, { detail: error }));
}

/** Object routes use the same 403/404 for a missing item, a role refusal and loss of
 * membership. Only the issuing visit may report what its bound chapter check establishes. */
export function reportMemberRefusal(
  chapter: string,
  member: string,
  error: unknown,
  current: () => boolean,
  collection = false,
) {
  if (!current() || !requiresAccessCheck(error)) return;
  if (
    memberChanged(error) ||
    responseStatus(error) === 401 ||
    (collection && responseStatus(error) === 404)
  ) {
    denyRecipient(chapter, member, error);
    return;
  }
  void api.me(chapter, member).then(
    (me) => {
      if (current() && me.member.id !== member) denyRecipient(chapter, member, differentMember);
    },
    (denied: unknown) => {
      if (current() && requiresAccessCheck(denied)) broadcast(chapter, member, denied);
    },
  );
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
