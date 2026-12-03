// A tab announces only that the session changed. Each listener asks its own chapter who signed in.
export function sessionChannel() {
  try {
    return new BroadcastChannel('nucleate-session-changed');
  } catch {
    // When cross-tab messaging is unavailable, proposal views still check on entry and resume.
    return undefined;
  }
}

export function announceSessionChange() {
  const channel = sessionChannel();
  channel?.postMessage(null);
  channel?.close();
}

// The chapter an invitation made this person a member of without signing them in. The usual
// sign-in follows, by a link that this browser opens some minutes later, perhaps in another tab:
// the way in then leads to that chapter and not to the person's first by name. It names a chapter
// and holds nothing secret; a name that is not one of the person's chapters is passed over, and
// the way in forgets it once it has led there (app.tsx).
export const invitedTo = 'invited-to';
