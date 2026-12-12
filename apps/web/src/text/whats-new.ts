/**
 * Plain-English copy for version updates, What's new, and opt-in release emails (story 12.3).
 * Imported only by lazy chunks (`update-banner.tsx`, `releases-card.tsx`, `whats-new-screen.tsx`)
 * so the shell bundle stays under budget.
 */
export const whatsNewWords = {
  banner: {
    heading: 'A new version is ready.',
    hint: 'Refresh when you are ready. Anything you are writing will be kept.',
    refresh: 'Refresh',
    later: 'Later',
    whatsNew: 'What’s new',
  },
  profileCard: {
    title: 'What’s new',
    whatFor: 'Read plain-English updates and choose whether to get release notes by email.',
    openWhatsNew: 'See what’s new',
    emailLabel: 'Release notes by email',
    emailHint: 'Off by default. Turn on to receive chapter release emails when a lead sends them.',
    statusLabel: 'Release notes email preference',
    optedInToast: 'Release emails turned on.',
    optedOutToast: 'Release emails turned off.',
    saveFailedToast: 'Could not save setting.',
    loadFailed: 'Your release email preference could not be loaded.',
  },
  screen: {
    title: 'What’s new',
    whatFor: 'Every update to nucleate.app, written in plain words.',
    empty: 'No releases have been posted yet.',
    loadFailed: 'Could not load what’s new.',
    versionLabel: (version: string) => `Version ${version}`,
    emailNoteOn: 'You opted in to release notes by email.',
    emailNoteOff: 'Release notes by email are off.',
    managePreference: 'Manage on your profile',
    previewButton: 'Preview email',
    hidePreview: 'Close preview',
    previewTitle: 'Email preview',
    previewSubject: 'Subject',
    previewRecipients: (count: number) =>
      count === 1
        ? '1 opted-in member will receive this email.'
        : `${count} opted-in members will receive this email.`,
    previewNoRecipients: 'No members have opted in yet.',
    previewFailed: 'Could not load the email preview. Try again.',
    sendButton: 'Send release notes',
    sentStatus: (when: string, count: number) =>
      count === 1 ? `Sent ${when} to 1 member.` : `Sent ${when} to ${count} members.`,
    sentToast: 'Release notes sent.',
    alreadySentToast: 'Already sent to chapter.',
    noRecipientsToast: 'No opted-in members yet.',
    sendFailedToast: 'Could not send release notes.',
  },
} as const;
