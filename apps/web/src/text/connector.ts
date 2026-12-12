import { text } from '../text';

/** Words for the Claude connection card on a member’s profile settings (story 11.2). */
export const claudeSettingsWords = {
  title: 'Claude',
  whatFor: 'Manage Claude’s access to your work in this chapter.',
  statusLabel: 'Claude connection status',
  connected: 'Connected.',
  notConnected: 'Not connected.',
  notConnectedHint: 'Claude cannot see or act on your tasks in this chapter.',
  lastWorked: (day: string, time: string) => `Last worked ${text.when(day, time)}.`,
  notUsedYet: 'Connected, not used yet.',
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
