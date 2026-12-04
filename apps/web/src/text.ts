import type { NotificationKind, TaskEventKind, XpKind } from '@nucleate/shared';

/**
 * Every string a person reads, in one place, so the words can be reviewed and translated together.
 * A heading is a title and ends without a full stop; the sentences under it end with one.
 */
export const text = {
  logo: 'Nucleate',
  // A moment, in the reader's own time zone: "Tue 1 Dec, 09:00". Under a notification and a feed row.
  when: (day: string, time: string) => `${day}, ${time}`,
  signIn: {
    title: 'Sign in to your chapter',
    howItWorks: 'We email you a link that signs you in.',
    // Where no link can be sent yet. "Sign-in" opens its sentence, so no line breaks at its hyphen.
    notSwitchedOn: 'Sign-in links are not switched on yet.',
    email: 'Email',
    send: 'Email me a sign-in link',
    notAnEmail: 'Enter your email address, such as name@example.org.',
    // A toast: one line, about thirty letters on the narrowest phone.
    notSent: 'Nothing was sent. Try again.',
    // The same words for every email, invited or not: they never say which it is.
    checkEmail: 'Check your email',
    onItsWay: (email: string) =>
      `If ${email} has an invitation, a sign-in link is on its way. It works once, for 15 minutes.`,
    anotherEmail: 'Use another email',
    // A link that was opened before, is older than 15 minutes or was never made: one screen for all.
    oldLink: 'This link no longer works',
    worksOnce: 'A sign-in link works once, for 15 minutes.',
    newLink: 'Ask for a new link',
  },
  // Where an invitation's link leads. One that was opened, ran out, was cancelled or never
  // existed gets one screen, as a sign-in link does.
  invitation: {
    oldInvitation: 'This invitation no longer works',
    // Its likeliest reader is its owner, who has joined and opens the email again.
    worksOnce:
      'An invitation works once, within 14 days. If you have joined, sign in with your email. If not, ask a lead of your chapter to send a new one.',
    toSignIn: 'Go to sign in',
    // Somebody the directory knew already: a member now, and not signed in by the invitation.
    joined: (chapter: string) => `You are now a member of ${chapter}`,
    // Also read by somebody signed in as another person: the words say whose sign-in is meant.
    signInToOpen: (chapter: string) =>
      `The invitation did not sign you in, because its email has an account already. Sign in with that email to open ${chapter}.`,
  },
  // A chapter's invitations, for its leads.
  invitations: {
    title: 'Invitations',
    whatFor: (chapter: string) =>
      `Invite people to ${chapter} by email. An invitation works once, within 14 days.`,
    emails: 'Email addresses',
    // Two lines at most on the narrowest phone, like the sentences that take its place.
    howToAdd: 'Press Enter after an address, or paste a list.',
    toInvite: 'People to invite',
    roleFor: (email: string) => `Role for ${email}`,
    remove: 'Remove',
    removeNamed: (email: string) => `Remove ${email}`,
    send: 'Send invitations',
    // Under the field. What is wrong stays in the field, to be corrected there.
    notAddresses: (count: number) =>
      count === 1
        ? 'This is not an email address. Correct it, or take it out.'
        : 'These are not email addresses. Correct them, or take them out.',
    nothingToSend: 'Enter an email address, such as name@example.org.',
    tooMany: (most: number) => `You can invite ${most} people at a time. Send these first.`,
    // Under an address the server did not invite. None says anything beyond this chapter.
    refused: {
      // What happened, and what to do: the others wait for this row to go.
      member: 'Already a member of this chapter. Remove it to send the others.',
      invited: 'Already invited: it is in the list below. Remove it to send the others.',
      address: 'This address cannot be invited. Remove it to send the others.',
    },
    // Toasts: one line, about thirty letters on the narrowest phone.
    sent: 'Invitations sent.',
    // After a send that had more people than one send takes: never "sent" alone while some wait.
    sentAndWaiting: (invited: number, waiting: number) =>
      `${invited} invited, ${waiting} more ${waiting === 1 ? 'waits' : 'wait'}.`,
    // At the field, above the rows that wait. A role is chosen on a row only: while the field holds
    // more than the rows, the sentence says what can be done now.
    waitHere: (invited: number, rows: number, waiting: number) => {
      const more = `${invited} invited. ${waiting} more ${waiting === 1 ? 'waits' : 'wait'}`;
      const roles = waiting === 1 ? 'a role' : 'their roles';
      if (rows === waiting)
        return `${more} here: choose ${roles} and press Send invitations again.`;
      if (rows === 0) return `${more} in the field: press Enter to choose ${roles}.`;
      const forRows = rows === 1 ? 'a role for the one' : `roles for the ${rows}`;
      return `${more}. Choose ${forRows} below and press Send invitations again.`;
    },
    noneSent: 'Nothing was sent. Check the list.',
    // No answer came: the server may have sent them all the same. The list below is asked anew.
    notSent: 'No answer. Check the list below.',
    sentAgain: 'Invitation sent again.',
    cancelled: 'Invitation cancelled.',
    notChanged: 'That did not work. Try again.',
    // The invitation was opened or cancelled a moment ago, by its owner or another lead.
    gone: 'Opened or cancelled already.',
    pending: 'Pending invitations',
    nobodyWaiting: 'Nobody is waiting to join. People you invite are listed here until they do.',
    notLoaded: 'The invitations could not be loaded.',
    daysLeft: (days: number) => (days === 1 ? '1 day left' : `${days} days left`),
    expired: 'Expired',
    sendAgain: 'Send again',
    sendAgainTo: (email: string) => `Send again to ${email}`,
    cancel: 'Cancel',
    cancelFor: (email: string) => `Cancel the invitation to ${email}`,
    // Where no email can be sent or kept: everywhere but the local app and the preview, for now
    // (question Q49, answer A20).
    notSwitchedOn: 'Invitations are not switched on yet. No email can be sent from here.',
  },
  onboarding: {
    title: 'Your first steps',
    progress: (done: number, total: number) => `${done} of ${total} complete`,
    done: 'Complete',
    empty: 'Your chapter has no onboarding steps.',
    failed: 'Your first steps could not be loaded.',
    mark: 'Mark complete',
    markStep: (title: string) => `Mark complete: ${title}`,
    manage: 'Manage onboarding',
    chapter: 'Chapter onboarding',
    members: 'Member progress',
    edit: 'Edit checklist',
    instructions: 'Choose which steps appear on Home. Members check off custom steps themselves.',
    newStep: 'New custom step',
    add: 'Add step',
    earlier: (title: string) => `Move ${title} earlier`,
    stuck: 'No progress for over 14 days',
    joined: (days: number) =>
      days === 0 ? 'Joined today' : days === 1 ? 'Joined 1 day ago' : `Joined ${days} days ago`,
    unnamed: 'Name not entered yet',
    noMembers: 'There are no members to show yet.',
    noSteps: 'The checklist has no steps.',
    changeFailed: 'The change could not be saved. Try again.',
    loadFailed: 'Chapter onboarding could not be loaded.',
    readFailed: 'Your visit could not be saved.',
    connect:
      'Add this address as a custom connector in Claude, then connect and allow access to your chapter.',
  },
  home: {
    title: 'Home',
    signedInAs: (name: string, role: string, chapter: string) =>
      `You are signed in as ${name}, ${role} of ${chapter}.`,
    signOut: 'Sign out',
    stillSignedIn: 'You are still signed in. Try again.',
    noChapterHere: 'There is no chapter here for you',
    checkAddress: 'Check the address, or go to the chapter you belong to.',
    toYourChapter: 'Go to your chapter',
  },
  // The places of a chapter, in the order of the rail. Until a place has content of its own it
  // says what will appear there, and offers a first step that can be taken today, which for now is
  // always a part of the member's profile (question Q57): to add it, or to change what was added.
  places: {
    home: {
      name: 'Home',
      toCome: 'Your tasks and your week will be here.',
      firstStep: ['Fill in your profile', 'Change your profile'],
    },
    // Board has content of its own since story 3.1: its words are under `tasks`.
    board: { name: 'Board' },
    focus: {
      name: 'Focus',
      toCome: 'Your focus sessions will be here, with who is working now.',
      firstStep: ['Set your time zone', 'Change your time zone'],
    },
    rank: {
      name: 'Rank',
      toCome: 'The week’s ranking will be here, with the XP from finished work.',
      firstStep: ['Add a photo', 'Change your photo'],
    },
    events: {
      name: 'Events',
    },
    playbooks: {
      name: 'Playbooks',
    },
    growth: {
      name: 'Growth',
      toCome: 'Your record, your goals and new opportunities will be here.',
      firstStep: ['Add skills to build', 'Change skills to build'],
    },
  },
  crew: {
    checkIn: 'Check-in',
    savingCheckIn: 'Saving check-in…',
    checkInClosed: 'Check-in has closed.',
    checkInUnavailable: 'Check-in isn’t available right now.',
    unconfirmedCheckIn: 'Check-in closed before your last change was confirmed.',
    attendees: 'Confirmed attendees',
    noAttendees: 'No confirmed attendees yet.',
    checked: (n: number) => `${n} checked in`,
    closed: 'This action is closed. Check the current event details.',
    published: 'A wrap-up has already been published. Your version is available below.',
    wrapUp: 'Event wrap-up',
    count: 'How many came',
    invalidCount: 'Enter a whole number from 0 to 999,999.',
    worked: 'What worked',
    improve: 'What to change',
    countHint: (n: number) => `${n} checked in. Include anyone who came without signing up.`,
    came: (n: number) => (n === 1 ? '1 person came' : `${n} people came`),
    publishWrap: 'Publish wrap-up',
    requiredWrap: 'Enter a few words.',
    unpublished: 'Your unpublished draft',
    discardWrap: 'Discard this draft',
    roles: 'Crew roles',
    emptyRoles: 'No crew roles yet.',
    assigned: 'Assigned member',
    name: 'Role name',
    add: 'Add role',
    take: 'Take role',
    tasks: 'Event tasks',
    template: 'Event setup checklist',
    templateHelp: 'Prepare the room and welcome attendees.',
    noTasks: 'No checklist tasks yet.',
    create: 'Create checklist tasks',
    board: 'Open event tasks on the board',
    budget: 'Budget',
    noLines: 'No budget lines yet.',
    item: 'Budget item',
    planned: 'Planned',
    spent: 'Spent',
    addLine: 'Add budget line',
    lineAdded: 'Your budget line was added.',
    selectedEdits: 'Your edits are ready. Choose Save changes to apply them.',
    proceed: 'Continue',
    save: 'Save changes',
    cancel: 'Cancel',
    edit: (name: string) => `Edit ${name}`,
    unsaved: 'You have unsaved budget changes.',
    originalValue: 'Unchanged in this tab',
    lineConflict:
      'This budget line changed in another tab. Use your edits to keep the fields you changed and the latest saved values for the other fields.',
    keepEditing: 'Keep editing',
    discardFor: (name: string) => `Discard draft and edit ${name}`,
    field: (name: string, currency: string) => `${name} (${currency})`,
    amount: (money: string, kind: 'planned' | 'spent' | 'approved' | 'left' | 'over') =>
      `${money} ${kind}`,
    noApproval: 'No approved estimate is recorded for this event.',
    loadFailed: 'The event crew could not be loaded.',
    failed: 'Your change could not be confirmed. Try again.',
    taken: 'Another member took this role.',
    changed: 'The saved details changed. Check the latest entry before trying again.',
    maximum: 'The event budget exceeds the supported total.',
    invalidMoney: (example: string) => `Enter a nonnegative amount such as ${example}.`,
    signedOut: 'Your session has ended. Sign in, then return to this tab to continue.',
    signIn: 'Sign in in a new tab',
    resumed: 'You’re signed in again. Retry your change.',
    identity: 'The signed-in member has changed. Reopen the event for this account.',
    reopen: 'Reopen event',
    denied: 'You no longer have permission to change this event.',
    reload: 'Reload crew',
    open: 'Open',
  },
  planning: {
    reviews: 'Review proposals',
    drafts: 'Event drafts',
    noReviews: 'No proposals are waiting for review.',
    noDrafts: 'There are no event drafts here yet.',
    message: 'Message to the proposer',
    ask: 'Ask a question',
    decline: 'Decline proposal',
    approve: 'Approve proposal',
    noteRequired: 'Write a message to ask a question or decline a proposal.',
    asked: 'Question sent.',
    earlierSaved: 'Earlier changes saved. Your newer edits are still unsaved.',
    earlierQuestion: 'Your previous question was sent. Your new message is still here.',
    earlierCreation: 'Your previous draft was created. Your new title is still here.',
    pending: {
      approve: 'Recording approval…',
      question: 'Sending question…',
      decline: 'Recording decline…',
      create: 'Creating draft…',
      save: 'Saving draft…',
      publish: 'Publishing event…',
    },
    created: 'Draft created.',
    approved: 'Approval recorded.',
    declined: 'Proposal declined.',
    compare: 'Compare changes',
    storedValues: 'Currently saved',
    localValue: 'Your edit',
    copyValue: (field: string) => 'Your edit to ' + field,
    publishedConflict:
      'This event has been published. You can still copy your unsaved edits below.',
    useSaved: 'Use saved values',
    selectedEdits: 'Your edits are ready. Save the draft to apply them.',
    selectedSaved: 'Using the saved values.',
    endOrder: 'The end must be after the start.',
    useEdits: 'Use my edits',
    retryPrevious: 'Retry previous change',
    emptyValue: 'Empty',
    draftTitle: 'Draft title',
    create: 'Create draft',
    owner: (name: string) => `Owner: ${name}`,
    unnamed: 'Chapter member',
    description: 'Description',
    location: 'Location',
    starts: (zone: string) => `Starts at (${zone})`,
    ends: (zone: string) => `Ends at (${zone})`,
    capacity: 'Capacity',
    save: 'Save draft',
    publish: 'Publish event',
    saved: 'Draft saved.',
    published: 'Event published.',
    publishedLink: 'View published event',
    private: 'Only the owner and chapter leads can open this draft.',
    approvedBudget: 'Approved budget',
    openDraft: 'Open event draft',
    proposer: (name: string) => `Proposed by ${name}`,
    needsSecond: 'Two different chapter leads must approve this budget.',
    invalid:
      'Check the title, dates and capacity. To publish, add a description, location, audience and at least one place.',
    failed: 'The change could not be confirmed. Check the current version and try again.',
    conflict: 'This was changed in another tab. Review the current version before trying again.',
    unavailable: 'This page is unavailable',
    readFailed: 'The event workspace could not be loaded.',
  },
  proposals: {
    mine: 'Your proposals',
    new: 'Propose an event',
    detail: 'Event proposal',
    submit: 'Submit proposal',
    title: 'Title',
    goal: 'Goal',
    audience: 'Who is it for?',
    roughDate: 'Rough date',
    needs: 'What does it need?',
    budget: (currency: string) => `Budget estimate (${currency})`,
    amount: 'Budget estimate',
    status: 'Status',
    statuses: {
      second: 'Awaiting a second lead',
      proposed: 'Awaiting review',
      question: 'Question from a lead',
      approved: 'Approved',
      declined: 'Declined',
    },
    comments: 'Lead comments',
    noComments: 'No comments from a lead yet.',
    empty: 'Your submitted event ideas will appear here.',
    missing: 'This proposal is unavailable',
    readFailed: 'Your proposal details could not be loaded.',
    listFailed: 'Your proposals could not be loaded.',
    submitted: 'Proposal submitted.',
    open: 'Open your proposal',
    currencyFailed: 'The chapter currency could not be loaded.',
    saveFailed: 'The submission could not be confirmed. Your draft is here. Try again.',
    memberChanged: 'Your sign-in has changed. Reload this page to continue.',
    reload: 'Reload page',
    signInForDraft:
      'Your session has ended. Sign in with the same account to continue your proposal in this tab.',
    signInToRead: 'Your session has ended. Sign in again to continue.',
    budgetMaximum: (maximum: string) => `Enter an estimate of ${maximum} or less.`,
    budgetPrecision: (currency: string, digits: number) =>
      digits === 0
        ? `Enter a whole amount in ${currency}, such as 0 or 12.`
        : `Enter an amount in ${currency} with up to ${digits} decimal ${digits === 1 ? 'place' : 'places'}, such as 0 or ${(12.5).toFixed(digits)}.`,
    currencyChanged: (amount: string, code: string) =>
      `Your draft estimate was ${amount} ${code}. Enter it in the chapter’s current currency.`,
    required: {
      title: 'Give the event a title.',
      goal: 'Describe what you want the event to achieve.',
      audience: 'Say who the event is for.',
      roughDate: 'Choose a calendar date.',
      needs: 'List what the event needs, or enter “None”.',
      budget: 'Enter an estimate in the stated currency, or 0 if the event has no cost.',
    },
  },
  events: {
    crew: 'Event crew',
    upcoming: 'Upcoming events',
    past: 'Past events',
    all: 'All events',
    empty: 'Events published by your chapter will appear here.',
    noUpcoming: 'No upcoming events.',
    noPast: 'No past events.',
    failed: 'Your chapter’s events could not be loaded.',
    detailFailed: 'This event could not be loaded.',
    sessionEnded: 'Your session has ended. Sign in to download this event.',
    signInAgain: 'Sign in again',
    calendarFailed: 'The calendar file could not be downloaded. Try Add to calendar again.',
    missing: 'This event is unavailable',
    when: 'When',
    where: 'Where',
    audience: 'Who it’s for',
    availability: 'Availability',
    zoneChange: (from: string, to: string) => `${from} to ${to}`,
    places: (n: number) => (n === 1 ? '1 place left' : `${n} places left`),
    reminder: 'Event tomorrow:',
    registration: 'Your signup',
    checkingSignup: 'Checking your signup…',
    confirmed: 'You’re going.',
    waiting: 'You’re on the waiting list.',
    notSignedUp: 'You haven’t signed up.',
    cancelled: 'Your signup was cancelled.',
    left: 'You left the waiting list.',
    closed: 'Signups are closed.',
    closedConfirmed: 'Signups are closed. Your place was confirmed.',
    closedWaiting: 'The waiting list closed before you got a place.',
    join: 'Sign up',
    wait: 'Join waiting list',
    cancel: 'Cancel signup',
    leave: 'Leave waiting list',
    attendees: 'Who’s coming',
    signedUp: 'Who signed up',
    nobodySignedUp: 'Nobody signed up.',
    noAttendees: 'Nobody has signed up yet.',
    unnamed: 'Chapter member',
    signInForSignup: 'Your session has ended. Sign in again to see your signup.',
    checked: 'The change could not be confirmed. We checked your signup again.',
    calendar: 'Add to calendar',
    details: 'Event details',
  },
  playbooks: {
    search: 'Search playbooks',
    category: 'Category',
    all: 'All categories',
    empty: 'Your chapter’s published playbooks will appear here.',
    matches: (count: number) => (count === 1 ? '1 playbook matches.' : `${count} playbooks match.`),
    noMatch: 'No playbooks match.',
    clear: 'Clear filters',
    failed: 'Your playbooks could not be loaded.',
    missing: 'Playbook not found',
    browse: 'Browse playbooks',
    contents: 'On this page',
    overview: 'Overview',
    owner: (name: string) => `Owner: ${name}`,
    leads: 'Chapter leads',
    reviewed: 'Last reviewed:',
    noReview: 'No review recorded',
    write: 'Write a playbook',
    competingDraft: (field: string) => `${field} changed in two tabs`,
    chooseDraft: 'Choose the text to keep.',
    emptyDraftValue: 'Empty field',
    keepDraftValue: 'Keep this text',
    reviewDraft: 'This draft changed in another tab. Check the latest text before publishing.',
    resumeDraft: (title: string) => (title ? `Resume draft “${title}”` : 'Resume untitled draft'),
    published: 'Playbook published.',
    edit: 'Edit playbook',
    title: 'Title',
    purpose: 'Purpose',
    body: 'Guide text',
    format:
      'Start a heading with ##, a list item with - or 1., and a checklist item with - [ ] or - [x]. Write links as [label](https://example.com).',
    preview: 'Preview',
    publish: 'Publish',
    backToEdit: 'Back to editing',
    cancel: 'Cancel',
    required: {
      title: 'Enter a title.',
      category: 'Enter a category.',
      purpose: 'Enter a purpose.',
      body: 'Enter the guide text.',
    },
    continueFrom: (n: number) => `Continue from version ${n}`,
    newerDraft: (n: number) =>
      `Version ${n} is available. Read the latest guide, then update your draft before publishing.`,
    memberChanged: 'Your sign-in changed. Reload this page to continue.',
    saveFailed: 'The playbook could not be saved. Try again.',
    conflict: 'A new version was published. Open the latest guide before publishing again.',
    openGuide: 'Open guide',
    history: 'Version history',
    earlier: 'Earlier version',
    later: 'Later version',
    version: (n: number) => `Version ${n}`,
    onlyVersion: 'This is the first published version.',
    restore: (n: number) => `Restore version ${n}`,
    restoreFailed: (n: number) => `The restore of version ${n} could not be confirmed.`,
    restored: (n: number) => `Version ${n} was restored.`,
    changed: (fields: string[]) =>
      fields.length ? 'Changed: ' + fields.join(', ') : 'These versions have the same content.',
    historyFailed: 'Version history could not be loaded.',
    suggest: 'Suggest a change',
    suggestion: 'Your suggestion',
    suggestions: 'Suggestions',
    send: 'Send suggestion',
    sent: 'Suggestion sent.',
    dismissRetry: 'Dismiss retry',
    previousSuggestion: 'Previous suggestion awaiting confirmation',
    suggestFailed: 'The suggestion could not be sent. Try again.',
    suggestionsFailed: 'Suggestions could not be loaded.',
    noSuggestions: 'No suggestions yet.',
    emptySuggestion: 'Write a suggestion before sending.',
    suggestedBy: (name: string) => `${name} suggested a change to`,
    reviewDue: 'Review due',
    restricted: 'Only chapter leads and coordinators can publish playbooks.',
  },
  // What stands around every screen of a chapter: the rail on a computer, the bar on a phone, and
  // the sheet behind More.
  shell: {
    places: 'Places',
    more: 'More',
    close: 'Close',
    // Under the member's name in the sheet: "Lead of Gamma".
    roleIn: (role: string, chapter: string) => `${role} of ${chapter}`,
    // An address inside a chapter that is none of its pages.
    noPage: 'There is no page here',
    choosePlace: 'Check the address, or choose a place to go on.',
  },
  // A page that is not for the member's role. Who it is for, and why, come from the one
  // permissions function: never a role written into a screen.
  forRole: {
    title: (who: string) => `This page is for ${who}`,
    roles: { lead: 'leads', coordinator: 'coordinators', member: 'members' },
    only: (who: string, chapter: string, to: string) => `Only ${who} of ${chapter} can ${to}.`,
    youAre: (role: string) => `You are ${role}.`,
    to: {
      invite: 'invite people',
      'manage-members': 'change roles, pause memberships and remove people',
      'manage-teams': 'create teams and choose who is on them',
      'manage-onboarding': 'manage onboarding',
      'change-settings': 'change the chapter’s settings',
      'publish-playbooks': 'write and revise playbooks',
      'publish-tasks': 'write drafts, publish tasks and decide on suggestions',
      'assign-tasks': 'assign tasks',
      'review-tasks': 'approve work or ask for changes',
      'review-proposals': 'review event proposals',
    },
  },
  // The chapter's tasks (Epic 3). Where tasks are is "Board"; the week's ranking is "Rank", and
  // never a board. A task says why it matters and what done looks like.
  tasks: {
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
      deleted: 'Comment deleted.',
      notKept: 'That did not work. Try again.',
      // No answer came: the server may have kept it. The activity is asked for anew.
      noAnswer: 'No answer. Check the activity.',
      // Somebody mentioned is no longer here, or the comment is gone meanwhile.
      noMember: 'Somebody you mention is no longer here.',
      gone: 'That comment is gone.',
    },
  },
  // What a member is told (story 3.3): a plain list on Home, until story 4.4 adds the bell and the emails.
  notifications: {
    title: 'Notifications',
    unread: 'Unread',
    caughtUp: 'You’re all caught up.',
    count: (n: number) => `Notifications, ${n} unread`,
    preferences: 'Email preferences',
    kinds: { mention: 'Mentions', review: 'Review results', digest: 'Weekly digest' },
    preferenceFailed: 'Your email settings could not be saved. Try again.',
    preferencesFailed: 'Your email settings could not be loaded.',
    stopped: 'These emails are turned off',
    stopFailed: 'Email preferences could not be updated. Try again.',
    stopInvalid: 'This email link is invalid',
    stopAdvice: 'Open Notifications in your chapter to change your email preferences.',
    opening: 'Opening notification…',
    openInbox: 'Open Notifications',
    unbound: 'Open this item from your own notifications.',
    changedMember:
      'Switch back to the account that opened this notification, then reload the page.',
    recipientChanged: 'Your sign-in changed.',
    sessionEnded: 'Your session has ended.',
    membershipEnded: 'You no longer have access to this chapter.',
    viewAccess: 'View chapter access',
    reload: 'Reload page',
    openFailed: 'This notification could not be opened',
    stopping: 'Updating email preferences…',
    // One line: what will be listed here.
    none: 'Event reminders, task updates, cheers and comments on your work will appear here.',
    notLoaded: 'The notifications could not be loaded.',
    // Each sentence has the task's title after it, in quotes, as a link, and `after` ends it: for
    // a task given to somebody else, with their name.
    told: {
      assigned: (by: string) => `${by} assigned you`,
      published: (by: string) => `${by} published your suggestion`,
      'taken-back': (by: string) => `${by} took back`,
      reassigned: (by: string) => `${by} gave`,
      submitted: (by: string) => `${by} sent`,
      approved: (by: string) => `${by} approved`,
      'sent-back': (by: string) => `${by} asked for changes to`,
      mentioned: (by: string) => `${by} mentioned you in a comment on`,
      // The nudges (story 3.7) are nobody's doing, so they name nobody: the task alone.
      'due-soon': () => 'Due in two days:',
      'due-today': () => 'Due today:',
      quiet: () => 'Are you still on',
      returned: (by: string) => `${by} did not answer the nudge about`,
      unanswered: () => 'You did not answer the nudge about',
    } satisfies Record<NotificationKind, (by: string) => string>,
    after: (kind: NotificationKind, to: string | null) =>
      ({
        assigned: '.',
        published: '. It is on the board.',
        'taken-back': '. It is open again.',
        reassigned: to ? ` to ${to}.` : '.',
        submitted: ' for review.',
        approved: '. It is done.',
        'sent-back': '.',
        mentioned: '.',
        'due-soon': '.',
        'due-today': '.',
        quiet: '?',
        returned: '. It is open again.',
        unanswered: '. It is open again.',
      })[kind],
    // Beside the time of a question that no longer stands: answered, or the task gone from the
    // holder's hands. It stays listed, and still leads to the task.
    over: 'No longer asked',
  },
  // Chapter news and the reader's own awards on Home.
  feed: {
    title: 'Feed',
    yourXp: (xp: number) => `You have ${xp} XP.`,
    // The member's own awards, each with what earned it: the task's title follows, in quotes, as
    // a link, and a full stop ends it.
    yourAwards: 'Your XP',
    earned: {
      'event-crew': (xp: number) => `${xp} XP for crewing`,
      'task-approved': (xp: number) => `${xp} XP for finishing`,
      onboarding: (xp: number) => `${xp} XP for finishing onboarding.`,
      'fast-review': (xp: number) => `${xp} XP for a fast review of`,
    } satisfies Record<XpKind, (xp: number) => string>,
    // One line: what will be listed here.
    none: 'Your chapter’s finished work and news will appear here.',
    cheer: (count: number) => `Cheer · ${count}`,
    comments: (count: number) => `Comments · ${count}`,
    addComment: 'Add a comment',
    post: 'Post comment',
    postFailed: 'Posting hasn’t been confirmed. Try again.',
    closedPostFailed: 'Posting hasn’t been confirmed. Open Comments to try again.',
    discardRetry: 'Discard retry',
    discardHint: 'A comment that already posted will stay.',
    noComments: 'No comments yet.',
    commentsFailed: 'The comments could not be loaded.',
    cheerFailed: 'Your cheer could not be updated. Try again.',
    activityOn: (cheers: number, comments: number) =>
      [
        cheers && `${cheers} ${cheers === 1 ? 'cheer' : 'cheers'}`,
        comments && `${comments} ${comments === 1 ? 'comment' : 'comments'}`,
      ]
        .filter(Boolean)
        .join(' and ') + ' on',
    more: 'Older entries',
    olderFailed: 'Older entries could not be loaded.',
    joined: ' joined the chapter.',
    onboarded: ' finished onboarding.',
    shared: (by: string) => `${by} shared a session`,
    wrapped: (by: string) => `${by} wrapped up`,
    published: (by: string) => `${by} published an event`,
    backToFeed: 'Back to feed',
    publicationMissing: 'This item is unavailable',
    publicationFailed: 'This item could not be loaded',
    notLoaded: 'The feed could not be loaded.',
    // Each sentence has the task's title after it, in quotes, as a link, and `after` ends it.
    finished: (by: string) => `${by} finished`,
    after: (xp: number) => `. ${xp} XP.`,
  },
  // A chapter's teams, which everybody sees and a lead starts and fills. A team's coordinator is a
  // "team coordinator" wherever it is named, so that it is never read as the chapter's role.
  teams: {
    title: 'Teams',
    whatFor: (chapter: string) => `The teams of ${chapter}: what each is for and who is in it.`,
    name: 'Team name',
    nameHint: (most: number) => `Up to ${most} letters.`,
    purpose: 'What the team is for',
    purposeHint: 'One line, such as what it does for the chapter.',
    create: 'Create team',
    noName: 'Enter the team’s name.',
    noPurpose: 'Say what the team is for.',
    taken: 'There is a team of this name already. Choose another.',
    none: 'Teams will be listed here, each with what it is for and who is in it.',
    notLoaded: 'The teams could not be loaded.',
    coordinatedBy: (name: string) => `Team coordinator: ${name}`,
    noCoordinator: 'No team coordinator yet',
    count: (members: number) =>
      members === 0 ? 'No members yet' : members === 1 ? '1 member' : `${members} members`,
    askingCount: (asking: number) => `${asking} asking to join`,
    // A team's own page.
    noTeam: 'There is no team here',
    standing: 'Where you stand',
    onIt: 'You are on this team.',
    // A lead asks nobody: they add people, themselves among them.
    leadNotOnIt: 'You are not on this team. To join it, add yourself below.',
    asked: 'You asked to join. A lead or the team coordinator will answer.',
    declined: 'Your request was not accepted. You can ask again.',
    ask: 'Ask to join',
    leave: 'Leave team',
    members: 'Members',
    teamCoordinator: 'Team coordinator',
    nobodyOnIt: 'Nobody is on this team yet.',
    toAdd: 'Member to add',
    chooseMember: 'Choose a member',
    add: 'Add to team',
    everybodyOnIt: (chapter: string) => `Everybody in ${chapter} is on this team.`,
    nameCoordinator: 'Name team coordinator',
    remove: 'Remove',
    removeNamed: (name: string) => `Remove ${name} from the team`,
    asking: 'Asking to join',
    accept: 'Accept',
    acceptNamed: (name: string) => `Accept ${name}`,
    decline: 'Decline',
    declineNamed: (name: string) => `Decline ${name}`,
    // Toasts: one line, about thirty letters on the narrowest phone.
    created: 'Team created.',
    notCreated: 'Not created. Try again.',
    // No answer came: the server may have made it. The list below is asked for again.
    noAnswer: 'No answer. Check the list.',
    askedToJoin: 'Request sent.',
    left: 'You left the team.',
    added: 'Added to the team.',
    removed: 'Removed from the team.',
    coordinatorNamed: 'Team coordinator named.',
    accepted: 'Request accepted.',
    declinedIt: 'Request declined.',
    notChanged: 'That did not work. Try again.',
    // Somebody else answered it a moment ago, or it was made already.
    answered: 'Answered already.',
    // Who was named left the team or the chapter a moment ago: the team is shown as it is now.
    changedMeanwhile: 'The team changed. See it now.',
  },
  // A chapter's settings, for its leads, and the history of their changes.
  settings: {
    title: 'Settings',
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
    // A comment a lead deleted that was not their own (story 3.6, answer A40).
    deletedComment: (who: string, author: string, task: string) =>
      `${who} deleted a comment by ${author} on “${task}”.`,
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
  },
  // A member's profile in one chapter: the step before Home on their first sign-in there, and
  // their profile page afterwards. The two share a form.
  profile: {
    welcome: (chapter: string) => `Welcome to ${chapter}`,
    whoYouAre: (chapter: string) =>
      `Tell the members of ${chapter} who you are. Only your name is needed now; the rest can wait.`,
    title: 'Your profile',
    whatFor: (chapter: string) => `What the members of ${chapter} see of you, and your settings.`,
    photo: 'Your photo',
    addPhoto: 'Add a photo',
    changePhoto: 'Change photo',
    removePhoto: 'Remove photo',
    photoHint: 'Shown in black and white, to the members of your chapter.',
    notAPhoto: 'This file is not a photo. Choose a JPEG, PNG or WebP image.',
    tooLarge: (megabytes: number) =>
      `This photo is larger than ${megabytes} MB. Choose a smaller one.`,
    name: 'Name',
    noName: 'Enter your name.',
    line: 'A line about you',
    lineHint: 'Such as what brought you to Nucleate.',
    work: 'What you study or work on',
    skills: 'Skills you have',
    wants: 'Skills you want to build',
    skillsHint: 'Separate them with commas.',
    tooManySkills: (most: number, longest: number) =>
      `List at most ${most}, each up to ${longest} letters.`,
    timeZone: 'Time zone',
    timeZoneHint: 'Dates and times are shown in it.',
    emailSeenBy: 'Who sees your email',
    emailHint: (email: string) => `Your email is ${email}.`,
    onlyYou: 'Only you',
    members: (chapter: string) => `The members of ${chapter}`,
    saveFirst: 'Save and continue',
    save: 'Save changes',
    // A pill does not break: the words fit the narrowest phone.
    asOthersSee: 'See how others see you',
    // Toasts: one line, about thirty letters on the narrowest phone.
    saved: 'Profile saved.',
    notSaved: 'Not saved. Try again.',
    // No answer came: the server may have saved it. What was typed stays where it is.
    noAnswer: 'No answer. Save again.',
    photoNotSaved: 'Photo not changed. Try again.',
    // No answer came: the photo shown is the one the app was asked for afterwards.
    photoAsKept: 'No answer. This is what is saved.',
    // Nor could it be asked: what is shown may not be what is kept.
    photoUnknown: 'No answer. Reload the page.',
  },
  // Somebody signed in whom no chapter has as a member now: removed, paused, or never joined.
  noChapter: {
    title: 'You are not in a chapter',
    // True of somebody removed, whom a lead invites again, and of somebody paused, whom a lead resumes.
    says: 'No chapter has you as a member now. A lead of your chapter can let you in again.',
  },
  // A chapter's people, for its members, and what a lead changes of one of them.
  people: {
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
  },
  // A member as the other members of their chapter see them.
  person: {
    // Told to a lead alone, at the page of somebody a lead removed: their name stays.
    removed: (chapter: string) => `No longer a member of ${chapter}.`,
    photo: (name: string) => `Photo of ${name}`,
    work: 'Studies or works on',
    skills: 'Skills',
    wants: 'Wants to build',
    email: 'Email',
    // At an address of a member's page where there is nobody this person can see: true in their
    // own chapter and in another's alike.
    nobody: 'There is nobody here',
    checkAddress: 'Nobody you can see has this address. Check it, or go to your chapter.',
    // The same, in one's own chapter, beside the rail.
    checkAddressHere: 'Nobody you can see has this address. Check it, or choose a place to go on.',
  },
  // A role as it stands in a sentence about one person, and as a word of its own.
  role: { lead: 'a lead', coordinator: 'a coordinator', member: 'a member' },
  roleName: { member: 'Member', coordinator: 'Coordinator', lead: 'Lead' },
  // Where an app such as Claude sends a person to approve its access. That screen's words are here,
  // but for two of `home`'s: who is signed in, and the way to one's chapter. Every one is the
  // product's own: the screen says only what is checked. The name an app gives itself is checked
  // by nobody, so the screen has no words for one (docs/DESIGN.md, section 5).
  connector: {
    chooseChapter: 'Choose a chapter to connect',
    title: 'An app asks to see who you are',
    willSee: 'It will be able to see',
    yourName: 'Your name',
    yourChapter: 'Your chapter',
    nothingElse: 'It cannot see anything else, and it cannot change anything.',
    // Where the access is sent is what is known of the app, and the last thing read before the
    // answer. In words a member knows: no address of their own device, which would tell them nothing.
    sentTo: {
      claude:
        'Its access is sent to Claude, at claude.ai. Allow only if you started connecting in Claude yourself, just now.',
      'this-device':
        'Its access is sent to an app on this device. Allow only if you started connecting in that app yourself, just now.',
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
  },
  load: {
    failed: 'This screen could not be loaded',
    checkConnection: 'Check your connection and try again.',
    retry: 'Try again',
    // Read out while a screen waits for its answer: its card has nothing else to say yet.
    waiting: 'Loading',
  },
  toast: {
    undo: 'Undo',
    // The key that moves the keyboard to Undo: its name as a key press carries it and as a person reads it.
    key: 'F8',
    // Read out between the message and Undo: "Task given back. Press F8 for Undo".
    pressKeyFor: 'Press F8 for',
  },
} as const;
