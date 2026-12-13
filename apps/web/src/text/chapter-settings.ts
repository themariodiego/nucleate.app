// Wording for the settings route, exported through the shared product catalogue.
export const settingsWords = {
  whatFor: (chapter: string) => `How ${chapter} works. Each change is listed in the history.`,
  name: 'Chapter name',
  // Two lines at most on the narrowest phone, like the sentence that takes its place.
  nameHint: (most: number) => `Up to ${most} letters. The chapter’s address stays as it is.`,
  noName: 'Enter the chapter’s name.',
  timeZone: 'Time zone',
  timeZoneHint: 'The chapter’s week starts and ends by its clock.',
  // Until a lead has saved a time zone, the menu holds the lead's own. As long as the hint above,
  // so that the two take the same lines.
  timeZoneNotSaved: 'Not saved yet: this is your device’s time zone.',
  weekStart: 'Week starts on',
  // "Rank" is the one word for the week's ranking. Not "board", which is where the tasks are.
  weekStartHint: 'Rank starts a new week on this day.',
  days: {
    monday: 'Monday',
    tuesday: 'Tuesday',
    wednesday: 'Wednesday',
    thursday: 'Thursday',
    friday: 'Friday',
    saturday: 'Saturday',
    sunday: 'Sunday',
  },
  accent: 'Accent',
  // What it does today, and no more: it is a colour of details.
  accentHint: 'From the Nucleate palette. It colours small details, such as people’s initials.',
  accents: { green: 'Green', blue: 'Blue', purple: 'Purple', yellow: 'Yellow' },
  leaderboard: 'Leaderboard',
  leaderboardHint: 'Who is listed on Rank.',
  leaderboards: {
    'opt-out': 'Everyone, with an opt-out',
    'opt-in': 'Only members who opt in',
    off: 'Off',
  },
  xp: 'XP for a finished task',
  // What may be entered, said before any mistake.
  xpHint: (least: number, most: number) =>
    `What an approved task earns, by its size. A whole number from ${least} to ${most}; a larger task earns at least as much as a smaller one.`,
  sizes: { xpSmall: 'Small task', xpMedium: 'Medium task', xpLarge: 'Large task' },
  notXp: (least: number, most: number) => `Enter a whole number from ${least} to ${most}.`,
  // Under the size that earns too little: the larger of two that are out of order.
  xpOrder: {
    xpMedium: 'A medium task earns at least as much as a small one.',
    xpLarge: 'A large task earns at least as much as a medium one.',
  },
  save: 'Save changes',
  // Above the button, and said to a screen reader as it changes: what the form holds that is not
  // saved, so that a chosen accent or a typed name is never taken for the chapter's own.
  notSavedYet: (what: string) => `Not saved yet: ${what}.`,
  allSaved: 'No changes to save.',
  notLoaded: 'The settings could not be loaded.',
  // Toasts: one line, about thirty letters on the narrowest phone.
  saved: 'Settings saved.',
  // Said only once the server has been asked: this browser's copy may be behind.
  nothingChanged: 'Nothing has changed.',
  // Nor could the server be asked whether anything has.
  notChecked: 'No answer. Try again.',
  notSaved: 'Not saved. Try again.',
  // The server holds the order of the three sizes against what the chapter has now, which this
  // page did not know: the settings are asked for anew.
  xpRefused: 'Not saved. Check the XP.',
  // No answer came: the server may have saved it. The history, asked for anew, says whether.
  noAnswer: 'No answer. Check the history.',
  history: 'History',
  noHistory:
    'No setting has been changed yet. Each change will be listed here, with who made it and when.',
  // "Greta Example changed the accent from “Green” to “Purple”."
  changed: (who: string, what: string, from: string, to: string) =>
    `${who} changed ${what} from ${from} to ${to}.`,
  // The first time zone a lead saves, where it is the one the chapter started on.
  set: (who: string, what: string, to: string) => `${who} set ${what} to ${to}.`,
  // A value that is words, not a number, as it stands in that sentence.
  quoted: (value: string) => `“${value}”`,
  // Whoever changed something through the server before saying their name.
  someone: 'A lead',
  // Fallback target member name when a member row has no display name.
  formerMember: 'Former member',
  // A comment a lead deleted that was not their own (story 3.6, answer A40).
  deletedComment: (who: string, author: string, task: string) =>
    `${who} deleted a comment by ${author} on “${task}”.`,
  // XP a lead corrected (story 8.1): the lead's reason follows, in quotation marks.
  correctedXp: (who: string, member: string, xp: number, reason: string) =>
    `${who} ${xp > 0 ? `added ${xp} XP to` : `took away ${-xp} XP from`} ${member}: “${reason}”.`,
  // Batch imports (story 11.5): count only, never email addresses.
  importedMembers: (who: string, count: number) =>
    `${who} imported ${count} ${count === 1 ? 'member invitation' : 'member invitations'}.`,
  importedEvents: (who: string, count: number) =>
    `${who} imported ${count} ${count === 1 ? 'past event' : 'past events'}.`,
  slackChanged: (who: string, action: 'connected' | 'updated' | 'disconnected') =>
    action === 'connected'
      ? `${who} connected Slack updates.`
      : action === 'disconnected'
        ? `${who} disconnected Slack updates.`
        : `${who} changed Slack settings.`,
  accountDeleted: (who: string) => `${who} deleted their account.`,
  releaseNotesSent: (who: string, version: string, count: number) =>
    `${who} sent release notes for version ${version} to ${count} ${count === 1 ? 'member' : 'members'}.`,
  roleChanged: (who: string, member: string, from: string, to: string) =>
    `${who} changed ${member}’s role from ${from} to ${to}.`,
  membershipPaused: (who: string, member: string) => `${who} paused ${member}’s membership.`,
  membershipResumed: (who: string, member: string) => `${who} resumed ${member}’s membership.`,
  memberRemoved: (who: string, member: string) => `${who} removed ${member} from the chapter.`,
  invitationSent: (who: string, role: string, count: number) =>
    count === 1
      ? `${who} invited one person as a ${role}.`
      : `${who} invited ${count} people as ${role}s.`,
  invitationCancelled: (who: string, role: string, count: number) =>
    count === 1
      ? `${who} cancelled an invitation for a ${role}.`
      : `${who} cancelled ${count} invitations for ${role}s.`,
  currency: 'Event budget currency',
  budgetLimit: (currency: string) => `Second approval above (${currency})`,
  budgetHint: 'Leave blank to require two leads for every positive estimate.',
  currencyChanged: 'The chapter currency changed. Check the amount before saving again.',
  unset: 'unset',
  what: {
    currency: 'the event budget currency',
    budgetLimitMinor: 'the second approval limit',
    name: 'the chapter’s name',
    timeZone: 'the time zone',
    weekStart: 'the week’s first day',
    accent: 'the accent',
    leaderboard: 'the leaderboard',
    xpSmall: 'the XP for a small task',
    xpMedium: 'the XP for a medium task',
    xpLarge: 'the XP for a large task',
  },
  // "Tue 24 Nov, 14:05", in the reader's own time zone.
  // The newest twenty are shown; this shows twenty more, of the hundred the server answers.
  showOlder: 'Show older changes',
  // Under the hundredth: there are more, and this page has no way to them yet.
  older: (shown: number) =>
    `These are the ${shown} newest changes. Older ones are kept, and cannot be read here yet.`,
} as const;
