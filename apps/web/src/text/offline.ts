/** Words for offline banner, queued actions, and replay notices (story 12.2). */
export const offlineWords = {
  title: 'You are offline',
  detail: 'Changes you make here will send when you are back.',
  waiting: (count: number) =>
    count === 1
      ? '1 change waiting to send when you are back.'
      : `${count} changes waiting to send when you are back.`,
  syncing: 'Sending your offline changes.',
  failedTitle: (count: number) =>
    count === 1
      ? 'An offline change did not go through'
      : 'Some offline changes did not go through',
  dismiss: 'Dismiss',
  pendingTag: 'Waiting to send',
  // Toasts: one line, under thirty letters on the narrowest phone.
  queuedToast: 'Saved offline. Sends later.',
  syncedToast: 'Saved your offline changes.',
  refusedToast: 'Change did not go through.',
  refusedReasons: {
    gone: 'Someone else took this task.',
    holdLimit: 'You hold three tasks already.',
    noMember: 'That member is no longer in this chapter.',
    snoozed: 'This nudge was already snoozed.',
    moved: 'This task changed before you reconnected.',
    generic: 'The server refused this change.',
  },
} as const;
