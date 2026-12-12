/** Words for the Install app card on a member’s profile settings (story 12.1). */
export const installAppWords = {
  title: 'Install app',
  whatFor: 'Keep nucleate.app on your computer or phone so it opens in one tap.',
  statusLabel: 'App install status',
  installed: 'Installed on this device.',
  installedHint: 'Open nucleate.app from its icon to pick up where you left off.',
  readyToInstall: 'Ready to install on this device.',
  readyHint: 'It opens in its own window with the Nucleate symbol and no browser bars.',
  installButton: 'Install nucleate.app',
  showSteps: 'Other devices',
  hideSteps: 'Hide steps',
  stepsHeading: 'Install from your browser',
  platforms: [
    {
      name: 'Windows',
      steps:
        'In Chrome or Edge, click the install icon in the address bar, or open the menu and choose Install nucleate.app.',
    },
    {
      name: 'Mac',
      steps:
        'In Chrome or Edge, click the install icon in the address bar. In Safari, choose File, then Add to Dock.',
    },
    {
      name: 'Android',
      steps:
        'In Chrome or Edge, open the browser menu and choose Install app or Add to Home screen.',
    },
    {
      name: 'iPhone',
      steps: 'In Safari, tap Share, then choose Add to Home Screen.',
    },
  ],
  // Toasts: one line, under thirty letters on the narrowest phone.
  installedToast: 'App installed.',
  dismissedToast: 'Install cancelled.',
} as const;
