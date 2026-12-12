import { text } from '../text';

/** Words for the Claude connection card on a member’s profile settings (stories 11.2 and 11.3). */
export const claudeSettingsWords = {
  title: 'Claude',
  whatFor: 'Manage Claude’s access to your work in this chapter.',
  statusLabel: 'Claude connection status',
  connected: 'Connected.',
  notConnected: 'Not connected.',
  notConnectedHint: 'Claude cannot see or act on your tasks in this chapter.',
  lastWorked: (day: string, time: string) => `Last worked ${text.when(day, time)}.`,
  notUsedYet: 'Connected, not used yet.',
  connectPageLink: 'Connect Claude',
  disconnect: 'Disconnect Claude',
  disconnectAsk: {
    title: 'Disconnect Claude?',
    means: 'Claude will lose access to your chapter at once. You can connect again any time.',
    confirm: 'Disconnect',
    cancel: 'Cancel',
  },
  // Toasts: one line, under thirty letters on the narrowest phone.
  disconnected: 'Claude disconnected.',
  disconnectFailed: 'Not disconnected. Try again.',
  failed: 'Claude’s connection status could not be loaded.',
} as const;

/** Words for the Connect Claude setup and status check page (story 11.3). */
export const connectClaudeWords = {
  back: 'Back to Profile',
  title: 'Connect Claude',
  whatFor: (chapter: string) =>
    `Connect your Claude account to work with your tasks, playbooks and events in ${chapter}.`,
  stepsHeading: 'How to connect',
  addressLabel: 'Connector address',
  copyAddress: 'Copy address',
  step1Title: '1. Copy the connector address',
  step1Body:
    'Use this address when adding nucleate.app in Claude. It stays the same for your chapter.',
  step2Title: '2. Add it as a custom connector in Claude',
  step2Body:
    'Open Claude, go to Settings, then Connectors, choose Add custom connector, and paste the address above.',
  step3Title: '3. Sign in and allow access',
  step3Body: (chapter: string) =>
    `Connect the new connector in Claude, sign in to nucleate.app when asked, and allow access for ${chapter}.`,
  planNote:
    'On Claude Free, Pro and Max, you add this connector to your own account. On a Claude Team plan, an organisation owner adds it once, and each member then connects.',
  checkHeading: 'Connection check',
  checkWhatFor: 'Check whether Claude is connected to this chapter and when it last worked.',
  connected: 'Connected.',
  notConnectedYet: 'Not connected yet.',
  connectedNotUsedYet: 'Connected — not used yet.',
  notConnectedHint: 'Follow the steps above in Claude, then press Check connection.',
  lastWorked: claudeSettingsWords.lastWorked,
  checkButton: 'Check connection',
  // Toasts: one line, under thirty letters on the narrowest phone.
  copiedAddress: 'Address copied.',
  copyFailed: 'Could not copy address.',
  checkedConnected: 'Claude is connected.',
  checkedNotConnected: 'Not connected yet.',
  checkFailed: 'Could not check connection.',
} as const;

/** Words for opening a published task in Claude (story 11.3). */
export const taskClaudeWords = {
  group: 'Claude',
  workWithClaude: 'Work on this with Claude',
  opensInNewTab: '(opens in a new tab)',
} as const;
