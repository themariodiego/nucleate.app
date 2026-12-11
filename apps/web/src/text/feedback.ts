// Wording for Feedback (story 10.1; R22). Loaded lazily with the Feedback screen.

export const feedbackWords = {
  title: 'Feedback',
  whatFor: 'Tell us about a problem, an idea or something working well.',
  failed: 'Feedback could not be loaded.',
  historyTitle: 'Your past feedback',
  historyList: 'Your past feedback',
  none: 'You have not sent any feedback yet.',
  // Toasts: one line, about thirty letters at most on the narrowest phone.
  sent: 'Feedback sent.',
  sentBefore: 'Sent before your change.',
  notSent: 'Not sent. Try again.',
  noAnswer: 'No answer. Check the list.',
  kinds: {
    problem: 'Problem',
    idea: 'Idea',
    praise: 'Praise',
  },
  statuses: {
    new: 'New',
    planned: 'Planned',
    done: 'Done',
    not_now: 'Not now',
  },
  attachedTitle: 'Attached automatically',
  pageLabel: 'Page',
  versionLabel: 'App version',
  itemMeta: (page: string, version: string) => `${page} · Version ${version}`,
  replyLabel: 'Reply from leads',
  form: {
    kind: 'Kind',
    kinds: {
      problem: { name: 'Problem' },
      idea: { name: 'Idea' },
      praise: { name: 'Praise' },
    },
    message: 'Message',
    messageHint: (letters: number) => `Up to ${letters} characters.`,
    messageMissing: 'Write a short message before sending.',
    shareName: 'Share my name if a lead passes this to the app’s maintainers',
    shareNameHint: 'Your chapter’s leads always see who sent feedback.',
    submit: 'Send feedback',
  },
};
