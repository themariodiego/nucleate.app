import type { TaskEventKind } from '@nucleate/shared';

/**
 * The chapter's tasks (Epic 3), exported through the shared product catalogue (`src/text.ts`)
 * so that the initial shell bundle stays lean until Board or a task is opened.
 */
export const taskWords = {
  whatFor: 'A task says why it matters and what done looks like, so that anybody can finish it.',
  newTask: 'New task',
  suggest: 'Suggest a task',
  // The four columns of the board, each with how many tasks it holds, and each one's list.
  columns: { open: 'Open', 'in progress': 'In progress', 'in review': 'In review', done: 'Done' },
  columnLists: {
    open: 'Open tasks',
    'in progress': 'Tasks in progress',
    'in review': 'Tasks in review',
    done: 'Done tasks',
  },
  // What will be in a column that holds nothing, so that an empty board still says how it works.
  columnEmpty: {
    open: 'No open tasks. A task is listed here once a lead or coordinator publishes it.',
    'in progress': 'Nothing in progress. A task somebody claims moves here.',
    'in review': 'Nothing in review. Work sent for review waits here.',
    done: 'Nothing done yet. Approved work is listed here.',
  },
  // On a phone, the row of column names, one column shown at a time.
  columnsOf: 'Columns',
  // The filters above the columns: one team or all, one size or any, and the member's own tasks.
  filters: 'Filters',
  allTeams: 'All teams',
  anySize: 'Any size',
  mine: 'Mine',
  noneMatch: 'No tasks here match your filter.',
  clearFilters: 'Clear filters',
  // A column's count while a filter is on: what is shown, of what the column holds.
  ofAll: (shown: number, all: number) => `${shown} of ${all}`,
  // Near the top, for those who may publish: what waits on them under the board, and the way there.
  waitsBelow: (count: number) =>
    count === 1
      ? '1 draft or suggestion waits below.'
      : `${count} drafts and suggestions wait below.`,
  notLoaded: 'The tasks could not be loaded.',
  // What is not on the board: for those who may publish, and for a member their own.
  offBoard: 'Drafts and suggestions',
  yourSuggestions: 'Your suggestions',
  draft: 'Draft',
  suggestedBy: (name: string) => `Suggested by ${name}`,
  waiting: 'A lead or coordinator will decide.',
  notPublished: 'Not published',
  // To the member whose suggestion it was: what became of it, and what they can do next. No
  // reason is kept with a decision, so the next step is to ask.
  notPublishedYours: 'Not published. Ask a lead or coordinator why.',
  example: 'Example',
  sizes: { small: 'Small', medium: 'Medium', large: 'Large' },
  withXp: (size: string, xp: number) => `${size} · ${xp} XP`,
  due: (day: string) => `Due ${day}`,
  // A task's own page.
  noTask: 'There is no task here',
  about: 'About this task',
  // Where a task on the board stands (story 3.3): who holds it, or who last gave it back and why;
  // in review (story 3.4), who sent it, and while it is held, who will review it (answer A7).
  heldByYou: 'You hold this task.',
  heldBy: (name: string) => `Held by ${name}.`,
  givenBackBy: (name: string, reason: string) => `Given back by ${name}: “${reason}”`,
  sentByYou: 'You sent this for review.',
  sentBy: (name: string) => `${name} sent this for review.`,
  willReview: (name: string) => `${name} will review it.`,
  // On a board card, cut to one line: the name first.
  willReviewOnCard: (name: string) => `${name} will review`,
  // Nobody can be named: the chapter's one lead holds a task they published themselves, and
  // only another lead could review it (story 3.5).
  anotherLeadReviews: 'Another lead will review it.',
  // Done (story 3.5): who did the work, in the holder's line's place, and under it who approved
  // it and what it earned.
  finishedByYou: 'You finished this task.',
  finishedBy: (name: string) => `${name} finished this task.`,
  approvedBy: (name: string, xp: number) => `Approved by ${name}. ${xp} XP earned.`,
  // The reviewer's comment, at the top of the task's page while its holder works on it again.
  changesAskedBy: (name: string) => `Changes asked by ${name}`,
  // The reviewer's controls (story 3.5): two groups, approving and asking for changes.
  review: 'Review',
  // The consequence before the press: it is final, and nothing takes it back.
  approveMeans: (name: string, xp: number) =>
    `Approving marks it done and gives ${name} ${xp} XP. This cannot be undone.`,
  approve: 'Approve',
  askForChanges: 'Ask for changes',
  changes: 'What to change',
  changesHint: 'A few lines for whoever did the work: what is missing or wrong.',
  noChanges: 'Say what to change.',
  // The groups of controls under a task somebody holds, each under its own heading.
  handIn: 'Hand in your work',
  giveItBack: 'Give it back',
  takeItBack: 'Take it back',
  // The form a task is handed in with (story 3.4).
  note: 'What you did',
  noteHint: 'A few lines on what you did, for whoever reviews it.',
  links: 'Links to your work',
  linksHint: 'One https link per line, up to five, as proof.',
  sendForReview: 'Send for review',
  noNote: 'Say what you did.',
  noLinks: 'Add at least one https link as proof.',
  // One sentence for each way a link is refused: what it is not, how long it may be, and twice.
  badLink: 'Every link must be a web address that starts with https://.',
  tooLongLink: (letters: number) => `A link has at most ${letters} letters.`,
  tooManyLinks: 'Add at most five links.',
  linkTwice: 'Each link once.',
  // Once sent, the submission is read and not written (story 3.4): story 3.5 sends it back. The
  // line above the task says that it was sent, so this one says only what follows.
  locked: 'You can change what you sent only if it is sent back.',
  whatWasDone: 'What was done',
  submittedViaClaude: 'Submitted through Claude',
  proof: 'Proof',
  claim: 'Claim task',
  giveBack: 'Give back',
  reason: 'Why you give it back',
  // For a lead or coordinator taking a task from its holder (answer A36).
  reasonToTake: 'Why you take it back',
  reasonHint: 'A short line for whoever takes it next.',
  noReason: 'Say why, in a few words.',
  assignTo: 'Assign to',
  assign: 'Assign',
  peopleNotLoaded: 'The people could not be loaded.',
  // Toasts: one line, about thirty letters on the narrowest phone.
  claimed: 'Task claimed.',
  givenBack: 'Task given back.',
  assigned: (name: string) => `Assigned to ${name}.`,
  sent: 'Sent for review.',
  approved: 'Approved. It is done.',
  sentBack: 'Sent back for changes.',
  notMoved: 'That did not work. Try again.',
  // Why a move was refused, said on the page and left there: a toast would be gone before it is read.
  refused: {
    // The limit is `mostHeld`, three, spelt out as a word in a sentence.
    holdLimit: 'You hold three tasks already. Give one back to claim this one.',
    holdLimitOf: (name: string) => `${name} holds three tasks already.`,
    gone: 'It has gone. Somebody claimed it a moment ago.',
    noMember: 'That person is no longer here.',
    // A snooze is had once for each hold (story 3.7): what to do instead, near the press.
    snoozed: 'You snoozed this once already. Answer with Yes, still on it.',
  },
  // The nudges (story 3.7): the question under a task its holder has gone quiet on, with what
  // follows without an answer, its two answers, and what a snooze leaves of it.
  nudge: {
    title: 'Are you still on it?',
    says: (by: string) =>
      `Nothing has happened on this task for a week. Without an answer by ${by} it goes back to Open.`,
    yes: 'Yes, still on it',
    snooze: 'Snooze for a day',
    // In the Snooze button's place once it was pressed for this hold.
    snoozedOnce: 'You snoozed this once already.',
    // Under where the task stands, while the snooze lasts.
    snoozedUntil: (until: string) => `Snoozed. No nudge about this task until ${until}.`,
    // Toasts: one line, about thirty letters on the narrowest phone.
    kept: 'Noted. It stays yours.',
    snoozed: 'Snoozed for a day.',
  },
  // Templates (story 3.8): a task's words kept for the next task like it, for whoever may
  // publish. The menu on the form for a new task, the group on a task's page, the button on
  // both, and the question before one goes.
  templates: {
    startFrom: 'Start from a template',
    noTemplate: 'No template',
    startHint: 'Fills the form with the template’s words.',
    noneYet: 'No templates yet. Save a task as a template to start the next from it.',
    group: 'Keep as a template',
    keepsWords:
      'Keeps its title, why it matters, what done looks like, size, team and playbook for the next task like it.',
    saveAs: 'Save as template',
    deleteIt: 'Delete this template',
    deleteAsk: {
      title: 'Delete this template?',
      means: 'What it put in the form stays. Tasks made from it stay as they are.',
      confirm: 'Delete',
      cancel: 'Cancel',
    },
    // Toasts: one line, about thirty letters on the narrowest phone.
    saved: 'Saved as a template.',
    exists: 'This template exists already.',
    deleted: 'Template deleted.',
    gone: 'That template is gone.',
    // No answer came: the server may have kept it, or deleted it, all the same.
    noAnswer: 'No answer. Check the templates.',
  },
  // The form a task is written in. Its titles: a new task, a member's suggestion, and a task
  // that is not on the board yet, opened by somebody who may publish it.
  titles: {
    new: 'New task',
    suggest: 'Suggest a task',
    draft: 'Draft',
    suggested: 'Suggested task',
    declined: 'Suggested task',
  },
  decides: 'A lead or coordinator decides whether to publish it.',
  title: 'Title',
  titleHint: 'What is to be done, in a few words.',
  why: 'Why it matters',
  // The two fields a task must fill before it is published say so before any mistake (answer A32).
  whyHint: 'Needed to publish: what it leads to for the chapter.',
  done: 'What done looks like',
  doneHint: 'Needed to publish: so exact that nobody has to ask.',
  // A menu whose label says all there is to say has no hint: Team, Playbook.
  team: 'Team',
  noTeam: 'No team',
  size: 'Size',
  sizeHint: 'How much work it is, with the XP it earns once done.',
  dueDate: 'Due date',
  // The last day to finish it is a day of the chapter's calendar, wherever its reader is.
  dueHint: (zone: string) => `By the chapter’s clock: ${zone}.`,
  playbook: 'Playbook',
  noPlaybook: 'No playbook',
  publish: 'Publish task',
  saveDraft: 'Save draft',
  // Back to the Board with nothing written; with something typed, leaving asks first.
  cancel: 'Cancel',
  leave: {
    title: 'Leave without saving?',
    means: 'What you typed will be lost.',
    stay: 'Stay',
    leave: 'Leave',
  },
  // One wording for suggesting: the Board's button, the page's title and the form's button.
  suggestIt: 'Suggest a task',
  decline: 'Don’t publish',
  noTitle: 'Enter a title.',
  noWhy: 'Say why it matters before you publish.',
  noDone: 'Say what done looks like before you publish.',
  // Toasts: one line, about thirty letters on the narrowest phone.
  published: 'Task published.',
  draftSaved: 'Draft saved.',
  suggested: 'Suggestion sent.',
  declined: 'Suggestion not published.',
  notSaved: 'Not saved. Try again.',
  // No answer came: the server may have kept it all the same.
  noAnswer: 'No answer. Check the board.',
  // Published or decided on by somebody else a moment ago: shown as it is now.
  changed: 'It changed meanwhile. Check it.',
  // What it named is no longer the chapter's: that choice is taken out, the rest stays as typed.
  teamGone: 'That team is gone. Check it.',
  playbookGone: 'That playbook is gone. Check it.',
  // A task's activity (story 3.6): what happened to it and the comments on it, in order, and
  // the field to add a comment. A mention is typed with @ and chosen from the chapter's people.
  activity: {
    title: 'Activity',
    none: 'Nothing yet. Comments, and what happens to this task, are listed here.',
    notLoaded: 'The activity could not be loaded.',
    // What happened, as a line under who did it; the reason or the comment follows, where there is one.
    did: {
      claimed: 'claimed this task.',
      assigned: (to: string) => `assigned it to ${to}.`,
      'given-back': 'gave it back.',
      submitted: 'sent it for review.',
      'sent-back': 'asked for changes.',
      approved: 'approved it.',
      // The nudges (story 3.7): the holder's answer, and the store's return of a task unanswered.
      'still-on-it': 'is still on it.',
      returned: 'did not answer whether they were still on it: it is open again.',
    } satisfies Record<TaskEventKind, string | ((to: string) => string)>,
    // Beside the time of a comment that was changed: the one mark an edit leaves.
    edited: 'Edited',
    // Beside the author's name when an action or comment came through Claude (story 11.2).
    viaClaude: 'through Claude',
    // The field, its label while a comment is written anew and while one is changed, and its hint.
    comment: 'Add a comment',
    editComment: 'Edit your comment',
    commentHint: 'Type @ to mention somebody. They are told.',
    add: 'Add comment',
    noComment: 'Write a comment.',
    // A mention is sent as the member's id, which is longer than the name typed: the words are
    // counted as they are sent, and the writer is told by how much.
    tooLong: (by: number) => `Too long. Shorten it by ${by} ${by === 1 ? 'letter' : 'letters'}.`,
    save: 'Save',
    cancel: 'Cancel',
    edit: 'Edit',
    delete: 'Delete',
    // The people offered for a mention, under the field, each a button; and when nobody matches.
    mention: 'Mention',
    mentionNamed: (name: string) => `Mention ${name}`,
    nobodyMatches: 'Nobody here matches.',
    // Before a comment goes: it is the author's own, and nothing brings it back.
    deleteAsk: {
      title: 'Delete this comment?',
      means: 'It cannot be brought back.',
      confirm: 'Delete',
      cancel: 'Cancel',
    },
    // Toasts: one line, about thirty letters on the narrowest phone.
    added: 'Comment added.',
    saved: 'Comment saved.',
    savedEarlier: 'Edit saved. Save new edits.',
    deleted: 'Comment deleted.',
    notKept: 'That did not work. Try again.',
    // No answer came: the server may have kept it. The activity is asked for anew.
    noAnswer: 'No answer. Check the activity.',
    // Somebody mentioned is no longer here, or the comment is gone meanwhile.
    noMember: 'Somebody you mention is no longer here.',
    gone: 'That comment is gone.',
  },
} as const;
