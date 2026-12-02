// A tab announces only that the session changed. Each listener asks its own chapter who signed in.
export const sessionChanges = 'nucleate-session-changed';

export function announceSessionChange() {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(sessionChanges);
  channel.postMessage(null);
  channel.close();
}
