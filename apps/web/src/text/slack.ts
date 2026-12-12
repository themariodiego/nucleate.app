// Wording for chapter Slack updates (story 11.4), exported through the shared product catalogue.
export const slackWords = {
  title: 'Slack updates',
  whatFor:
    'Post public chapter updates to a Slack channel using an incoming webhook. Private work — 1:1s, goals, partners and feedback — is never posted.',
  connected: 'Connected',
  webhookLabel: 'Slack webhook address',
  webhookHintNew: 'Paste a https://hooks.slack.com/services/… address from your Slack app.',
  webhookHintSaved: 'Leave blank to keep the saved webhook, or paste a new address to replace it.',
  webhookInvalid: 'Enter a Slack webhook address starting with https://hooks.slack.com/services/.',
  webhookNeeded: 'Enter a Slack webhook address before saving.',
  updatesLegend: 'Which updates to post',
  updates: {
    taskPublished: 'New tasks published on the board',
    taskCompleted: 'Tasks completed',
    eventPublished: 'New events published',
    playbookPublished: 'Playbooks published or updated',
  },
  privacyNote: 'Never includes 1:1s, season goals, partners, feedback or member emails.',
  save: 'Save Slack settings',
  sendTest: 'Send a test',
  disconnect: 'Disconnect',
  disconnectSheet: {
    title: 'Disconnect Slack?',
    means: 'Your chapter’s saved Slack webhook will be removed and queued updates will stop.',
    confirm: 'Disconnect Slack',
    cancel: 'Cancel',
  },
  // Toasts: one line, <= 30 characters on the narrowest (320px) phone.
  saved: 'Slack settings saved.',
  disconnected: 'Slack disconnected.',
  testSent: 'Test post sent.',
  noWebhook: 'Save a webhook first.',
  notSaved: 'Not saved. Try again.',
  testFailed: 'Test not sent. Try again.',
  notLoaded: 'Slack settings could not be loaded.',
  recentPosts: 'Recent Slack posts',
  noPosts: 'No Slack posts yet.',
  statuses: {
    queued: 'Queued',
    delivered: 'Posted',
    failed: 'Could not post',
  },
} as const;
