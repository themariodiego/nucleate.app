import { clearLastPlace, hasPendingProposalReturn } from './pwa/last-place';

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

export type SessionChangeReason = 'signed-out' | 'account-deleted' | 'invitation-signed-in';

export function isWipeSessionMessage(data: unknown): boolean {
  if (!data || typeof data !== 'object' || !('reason' in data)) return false;
  const { reason } = data as { reason?: unknown };
  return (
    reason === 'signed-out' || reason === 'account-deleted' || reason === 'invitation-signed-in'
  );
}

export function announceSessionChange(reason?: SessionChangeReason) {
  const wipeAll =
    reason === 'signed-out' || reason === 'account-deleted' || reason === 'invitation-signed-in';
  clearLastPlace(
    !wipeAll && hasPendingProposalReturn() ? { keepSessionProposal: true } : undefined,
  );
  const channel = sessionChannel();
  channel?.postMessage(wipeAll ? { reason } : null);
  channel?.close();
}

/**
 * Subscribes to cross-tab sign-out / account-deletion / invitation sign-in broadcasts so every
 * tab — including non-chapter routes (`/`, `/privacy`, `/sign-in`) — wipes all stored drafts
 * immediately.
 */
export function listenForSessionWipe(
  onWipe: () => void = () => {
    clearLastPlace();
  },
): () => void {
  const changes = sessionChannel();
  const onMessage = (event: MessageEvent) => {
    if (isWipeSessionMessage(event.data)) onWipe();
  };
  changes?.addEventListener('message', onMessage);
  return () => {
    changes?.removeEventListener('message', onMessage);
    changes?.close();
  };
}
