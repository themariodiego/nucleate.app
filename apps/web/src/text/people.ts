/**
 * Wording for a chapter's people directory and membership controls (story 2.5), exported through
 * the shared product catalogue (`src/text.ts`) so that it loads only with the People screens.
 */
export const peopleWords = {
  title: 'People',
  awaitingName: 'Awaiting a name',
  awaitingHelp: 'These members opened their invitation and have yet to finish their profile.',
  registration: (reference: string) => `Registration ${reference}`,
  removeAwaiting: (label: string) => `Remove ${label}`,
  awaitingReadFailed: 'The list of members awaiting a name could not be loaded.',
  removeMembership: 'Remove',
  confirmAwaiting: 'Confirm removal',
  cancelAwaiting: 'Cancel',
  membershipRemoved: 'Membership removed.',
  removeFailed: 'The membership could not be removed. Try again.',
  whatFor: (chapter: string) => `Everyone in ${chapter}, and what they are good at.`,
  aboutDirectory: 'Find chapter members and their skills.',
  search: 'Search by name or skill',
  listOf: (chapter: string) => `People in ${chapter}`,
  // Said to a screen reader as the list changes under the search.
  found: (count: number) => (count === 1 ? '1 person' : `${count} people`),
  noMatch: (typed: string) => `Nobody here matches “${typed}”.`,
  notLoaded: 'The people could not be loaded.',
  paused: 'Paused',
  you: 'You',
  onTeams: (teams: string) => `On ${teams}`,
  noTeam: 'On no team yet',
  onlyLead: 'You are the only lead. Make someone else a lead first.',
  change: 'Change',
  changeNamed: (name: string) => `Change ${name}`,
  // The choices, each a button, and the question each leads to.
  make: (role: string) => `Make ${role.toLowerCase()}`,
  pause: 'Pause membership',
  resume: 'Resume membership',
  remove: (chapter: string) => `Remove from ${chapter}`,
  // Leads to a page of its own (story 8.1).
  correctXp: 'Correct XP',
  cancel: 'Cancel',
  ask: {
    role: (name: string, role: string) => `Make ${name} ${role}?`,
    ownRole: (role: string) => `Make yourself ${role}?`,
    ownRoleMeans: (chapter: string) =>
      `You will no longer be a lead of ${chapter}. Only a lead can make you one again.`,
    pause: (name: string) => `Pause ${name}?`,
    pauseMeans: (chapter: string) =>
      `They cannot open ${chapter} until a lead resumes them, and an app they connected, such as Claude, is disconnected.`,
    pauseButton: 'Pause',
    resume: (name: string) => `Resume ${name}?`,
    resumeMeans: (chapter: string) =>
      `They can open ${chapter} again. An app they had connected, such as Claude, has to be connected again.`,
    resumeButton: 'Resume',
    remove: (name: string, chapter: string) => `Remove ${name} from ${chapter}?`,
    removeMeans: (chapter: string) =>
      `They can no longer open ${chapter}, and they leave its teams. What they did stays under their name.`,
    removeButton: 'Remove',
  },
  // Toasts: one line, about thirty letters on the narrowest phone.
  changed: {
    role: 'Role changed.',
    paused: 'Membership paused.',
    active: 'Membership resumed.',
    removed: 'Member removed.',
  },
  lastLead: 'A chapter needs a lead.',
  gone: 'This person is no longer here.',
  notALead: 'Only a lead can do that.',
  notChanged: 'That did not work. Try again.',
  // No answer came: the server may have made the change. The list is asked for anew.
  noAnswer: 'No answer. Check the list.',
} as const;
