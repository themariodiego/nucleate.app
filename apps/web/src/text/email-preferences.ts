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
  // Confirmation step so email link scanners cannot auto-unsubscribe members on page load (Q48).
  stopConfirmTitle: 'Turn off these emails',
  stopConfirmSays: 'Press Turn off emails to stop receiving this kind of email.',
  stopConfirmAction: 'Turn off emails',
} as const;
