import { clearLastPlace } from './pwa/last-place';

// A tab announces only that the session changed. Each listener asks its own chapter who signed in.
export function sessionChannel() {
  try {
    return new BroadcastChannel('nucleate-session-changed');
  } catch {
    // When cross-tab messaging is unavailable, proposal views still check on entry and resume.
    return undefined;
  }
}

let deletingAccount = false;

export function setDeletingAccount(active: boolean) {
  deletingAccount = active;
}

export function isDeletingAccount() {
  return deletingAccount;
}

export function announceSessionChange() {
  clearLastPlace();
  const channel = sessionChannel();
  channel?.postMessage(null);
  channel?.close();
}
