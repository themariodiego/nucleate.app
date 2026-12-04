// Read only on the notification preferences and unsubscribe screens.
export const emailPreferenceWords = {
  preferences: 'Email preferences',
  kinds: { mention: 'Mentions', review: 'Review results', digest: 'Weekly digest' },
  preferenceFailed: 'Your email settings could not be saved. Try again.',
  preferencesFailed: 'Your email settings could not be loaded.',
  stopped: 'These emails are turned off',
  stopFailed: 'Email preferences could not be updated. Try again.',
  stopInvalid: 'This email link is invalid',
  stopAdvice: 'Open Notifications in your chapter to change your email preferences.',
  stopping: 'Updating email preferences…',
} as const;

// The native notice-opening route can also explain an unbound or changed recipient.
export const noticeEntryWords = {
  openInbox: 'Open Notifications',
  unbound: 'Open this item from your own notifications.',
  changedMember: 'Switch back to the account that opened this notification, then reload the page.',
} as const;
