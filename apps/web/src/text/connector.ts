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
  notUsedYet: 'Not used yet.',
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
  connectedNotUsedYet: claudeSettingsWords.notUsedYet,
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

/**
 * Words for the OAuth consent screen where an app such as Claude asks to connect. Kept out of the
 * initial shell bundle because `/authorize` loads lazily.
 */
export const consentWords = {
  chooseChapter: 'Choose a chapter to connect',
  title: 'An app asks to see who you are',
  chapterTitle: 'An app asks to connect to your chapter',
  willSee: 'It will be able to see',
  willAccess: 'It will be able to',
  yourName: 'Your name and role',
  yourChapter: 'Your chapter',
  seeChapterContext: 'See your name, chapter, tasks, playbooks, and upcoming events',
  seeChapterOnly: 'See chapter tasks, playbooks, and upcoming events',
  seeIdentityOnly: 'See your name, role, and chapter',
  taskActions: 'Claim, comment on, and submit tasks after you confirm',
  nothingElse: 'It cannot see anything else, and it cannot change anything.',
  readOnlyNote: 'It cannot change anything.',
  neverSee:
    'Never sees 1:1s, goals, partners, feedback, or focus time. Disconnect in your profile.',
  // Where the access is sent is what is known of the app, and the last thing read before the
  // answer. In words a member knows: no address of their own device, which would tell them nothing.
  sentTo: {
    claude: 'Sent to Claude, at claude.ai. Allow only if you started connecting there.',
    'this-device': 'Sent to an app on this device. Allow only if you started connecting there.',
  },
  allow: 'Allow access',
  refuse: 'Don’t allow',
  // A toast: one line, about thirty letters on the narrowest phone.
  notSent: 'Nothing was sent. Try again.',
  // Signed out: why the person is here, and that signing in is not a way off this screen.
  signInFirst: 'An app asks to connect to nucleate.app',
  comeBack: 'Sign in to see what it asks. You will come back to this screen.',
  signIn: 'Sign in',
  unusable: 'This request cannot be used',
  startAgain:
    'It is incomplete, or it was opened too long ago. Go back to the app you were connecting, and start again from there.',
} as const;
