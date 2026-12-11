// Wording for Season goals (story 9.2, R20), exported through the shared product catalogue.

export const goalWords = {
  title: 'Season goals',
  fromGrowth: 'Set your season goals',
  back: 'Back to Growth',
  forSeason: (name: string) =>
    `Set up to three goals for ${name}. Private unless you share them with leads.`,
  forThisSeason: 'Set up to three goals for this season. Private unless you share them with leads.',
  count: (count: number, max: number) => `${count} of ${max} goals`,
  list: 'Your goals',
  none: 'No goals yet. Write up to three goals to guide your work this season.',
  failed: 'Goals could not be loaded.',
  limitReached: 'You have set all 3 goals for this season. Edit or remove one to make room.',
  // Form fields and actions.
  addHeading: 'Add a goal',
  goalLabel: 'Goal',
  goalHint: (letters: number) => `One line of ${letters} letters at most, such as Lead a workshop.`,
  goalMissing: 'Write what your goal is.',
  noteLabel: 'Notes (optional)',
  noteHint: (letters: number) => `Up to ${letters} letters on why it matters.`,
  visibilityLabel: 'Who can see this goal',
  visibilityHint: 'Private by default. Only chapter leads see shared goals.',
  visibilityOptions: {
    private: { name: 'Only you' },
    leads: { name: 'Leads can see this' },
  },
  addButton: 'Add goal',
  edit: 'Edit',
  save: 'Save',
  cancel: 'Cancel',
  remove: 'Delete',
  // Visibility status and toggle on each goal.
  sharedStatus: 'Leads can see this.',
  privateStatus: 'Only you can see this.',
  shareToggle: 'Leads can see this',
  // Confirmation sheet for deleting a goal.
  deleteAsk: {
    title: 'Delete this goal?',
    means: 'This removes the goal and its task links.',
    confirm: 'Delete',
    cancel: 'Cancel',
  },
  // Linked tasks under a goal.
  linkedTasks: 'Linked tasks',
  linkedTasksFor: (goalTitle: string) => `Linked tasks for ${goalTitle}`,
  noTasksLinked: 'No tasks linked yet.',
  linkTaskLabel: (goalTitle: string) => `Link a task to ${goalTitle}`,
  chooseTask: 'Choose a task to link',
  linkTaskButton: 'Link task',
  unlink: 'Unlink',
  unlinkTask: (taskTitle: string) => `Unlink ${taskTitle}`,
  // Shared goals card for leads.
  sharedHeading: 'Shared by members',
  sharedAbout: 'Goals chapter members chose to share with leads this season.',
  sharedNone: 'No members have shared goals yet.',
  // Task detail goal-linking card.
  taskLink: {
    title: 'Season goals',
    about: 'Link this task to one of your goals for this season.',
    empty: 'You have not set any season goals yet.',
    manage: 'Manage season goals',
  },
  // Toasts (under ~30 letters so they fit one line at 320px).
  added: 'Goal added.',
  updated: 'Goal saved.',
  deleted: 'Goal deleted.',
  sharedToast: 'Shared with leads.',
  privateToast: 'Made private.',
  taskLinked: 'Task linked.',
  taskUnlinked: 'Task unlinked.',
  limitToast: 'You already have 3 goals.',
  changedToast: 'Saved before your change.',
  notSaved: 'Not saved. Try again.',
  noAnswer: 'No answer. Check your goals.',
};
