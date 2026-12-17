import type { NotificationKind, XpKind } from '@nucleate/shared';
import { timeWorked } from './text/time-worked';
export { crewWords } from './text/event-crew';
export { emailPreferenceWords } from './text/email-preferences';
export { noticeEntryWords } from './text/notification-entry';

export { settingsWords } from './text/chapter-settings';
export { planningWords } from './text/event-planning';
export { feedbackWords } from './text/feedback';
export { fileLinkWords } from './text/file-links';
export { focusWords } from './text/focus';
export { goalWords } from './text/goals';
export { growthWords } from './text/growth';
export { healthWords } from './text/health';
export { importWords } from './text/imports';
export { invitationLinkWords, invitationWords } from './text/invitations';
export { oneOnOneWords } from './text/one-on-ones';
export { peopleWords } from './text/people';
export { perkWords } from './text/perks';
export { opportunityWords } from './text/opportunities';
export { partnerWords } from './text/partners';
export { rankWords } from './text/rank';
export { slackWords } from './text/slack';
export { taskWords } from './text/tasks';

/**
 * A figure of XP. Under nought, where a lead's correction can take a total (story 8.1), it has a
 * minus sign, never a hyphen.
 */
const xpFigure = (xp: number) => (xp < 0 ? `\u2212${-xp}` : String(xp));

/**
 * The public catalogue for product wording, including sections that load with their screen.
 * A heading is a title and ends without a full stop; the sentences under it end with one.
 */
export const text = {
  logo: 'Nucleate',
  // A moment, in the reader's own time zone: "Tue 1 Dec, 09:00". Under a notification and a feed row.
  when: (day: string, time: string) => `${day}, ${time}`,
  // XP as a figure, wherever it is shown: Home, the XP history, My week, Rank.
  xp: xpFigure,
  partners: { title: 'Partners' },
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
    tooManyRequests: 'Too many requests. Wait a few minutes and try again.',
    tooManyTitle: 'Too many requests',
    waitAndRetry: 'Wait a few minutes and try again.',
    // The same words for every email, invited or not: they never say which it is.
    checkEmail: 'Check your email',
    onItsWay: (email: string) =>
      `If ${email} has an invitation, a sign-in link is on its way. It works once, for 15 minutes.`,
    anotherEmail: 'Use another email',
    // A link that was opened before, is older than 15 minutes or was never made: one screen for all.
    oldLink: 'This link no longer works',
    worksOnce: 'A sign-in link works once, for 15 minutes.',
    newLink: 'Ask for a new link',
    // Confirmation step so email link scanners cannot burn a one-time token on page load (Q48).
    confirmTitle: 'Finish signing in',
    confirmSays: 'Press Sign in to open your chapter workspace.',
    confirmAction: 'Sign in',
    privacy: 'Privacy',
    accountDeleted: 'Your account has been deleted.',
  },
  // A chapter's invitations, for its leads. Full wording lives in `text/invitations.ts`.
  invitations: {
    title: 'Invitations',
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
    stillSignedIn: 'Still signed in. Try again.',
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
    // Focus has content of its own since story 7.1: its words are in `text/focus.ts`.
    focus: { name: 'Focus' },
    // Rank has content of its own since story 8.2: its words are in `text/rank.ts`.
    rank: { name: 'Rank' },
    events: {
      name: 'Events',
    },
    playbooks: {
      name: 'Playbooks',
    },
    // Growth has content of its own since story 9.1: its words are in `text/growth.ts`.
    growth: {
      name: 'Growth',
    },
  },
  crew: {
    roles: 'Crew roles',
    tasks: 'Event tasks',
    budget: 'Budget',
    item: 'Budget item',
    planned: 'Planned',
    spent: 'Spent',
  },
  planning: {
    reviews: 'Review proposals',
    drafts: 'Event drafts',
    compare: 'Compare changes',
    storedValues: 'Currently saved',
    localValue: 'Your edit',
    useSaved: 'Use saved values',
    selectedSaved: 'Using the saved values.',
    useEdits: 'Use my edits',
    openDraft: 'Open event draft',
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
    skipToMain: 'Skip to main content',
    places: 'Places',
    more: 'More',
    close: 'Close',
    feedback: 'Feedback',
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
      'correct-xp': 'correct a member’s XP',
      'manage-teams': 'create teams and choose who is on them',
      'manage-onboarding': 'manage onboarding',
      'change-settings': 'change the chapter’s settings',
      'publish-playbooks': 'write and revise playbooks',
      'publish-tasks': 'write drafts, publish tasks and decide on suggestions',
      'assign-tasks': 'assign tasks',
      'review-tasks': 'approve work or ask for changes',
      'review-proposals': 'review event proposals',
      'run-seasons': 'start and end seasons',
      'offer-perks': 'list perks',
      'confirm-perks': 'confirm perks',
      'see-shared-goals': 'see goals members share with leads',
      'post-opportunities': 'post opportunities',
      'send-feedback': 'send feedback',
      'handle-feedback': 'handle feedback',
      'see-chapter-health': 'see chapter health',
      'import-data': 'import members and past events',
      'manage-slack': 'manage Slack updates',
      'attach-file-links': 'attach file links',
      'export-chapter': 'export the chapter’s content',
      'send-release-notes': 'send release notes',
    },
  },
  // The chapter's tasks (Epic 3). Detailed wording lives in `text/tasks.ts`.
  tasks: {
    whatFor: 'A task says why it matters and what done looks like, so that anybody can finish it.',
  },
  // What a member is told (story 3.3): a plain list on Home, until story 4.4 adds the bell and the emails.
  notifications: {
    title: 'Notifications',
    unread: 'Unread',
    caughtUp: 'You’re all caught up.',
    count: (n: number) => `Notifications, ${n} unread`,
    opening: 'Opening notification…',
    recipientChanged: 'Your sign-in changed.',
    sessionEnded: 'Your session has ended.',
    membershipEnded: 'You no longer have access to this chapter.',
    viewAccess: 'View chapter access',
    reload: 'Reload page',
    openFailed: 'This notification could not be opened',
    // One line: what will be listed here.
    none: 'Event reminders, task updates, cheers and comments on your work will appear here.',
    notLoaded: 'The notifications could not be loaded.',
    partnerOverdue: 'Overdue next step for',
    partnerRenewal: (day: string) => `Renewal due ${day} for`,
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
    feedbackStatus: (by: string, status: 'new' | 'planned' | 'done' | 'not_now') =>
      `${by} marked your feedback ${{ new: 'New', planned: 'Planned', done: 'Done', not_now: 'Not now' }[status]}:`,
  },
  // Chapter news and the reader's own awards on Home.
  feed: {
    title: 'Feed',
    yourXp: (xp: number) => `You have ${xpFigure(xp)} XP.`,
    // The member's own awards, each with what earned it: the task's title follows, in quotes, as
    // a link, and a full stop ends it.
    yourAwards: 'Your XP',
    earned: {
      'event-crew': (xp: number) => `${xp} XP for crewing`,
      'task-approved': (xp: number) => `${xp} XP for finishing`,
      onboarding: (xp: number) => `${xp} XP for finishing onboarding.`,
      'fast-review': (xp: number) => `${xp} XP for a fast review of`,
      focus: (xp: number) => `${xp} XP for focus time.`,
    } satisfies Record<Exclude<XpKind, 'correction'>, (xp: number) => string>,
    // A lead's correction (story 8.1): their reason follows, in quotes, and a full stop ends it.
    corrected: (by: string, xp: number) =>
      xp > 0 ? `${by} added ${xp} XP:` : `${by} took away ${-xp} XP:`,
    // The way from Home to every entry, and that page's title (story 8.1).
    history: 'XP history',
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
    /** Under the line of a session its member shared: how long they worked, and on what. */
    sharedOn: (minutes: number, on: string) => `${timeWorked(minutes)} on “${on}”.`,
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
    previousNameTaken: 'The previous name was taken.',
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
  },
  // Chapter health (story 10.3; R23), for leads alone. Detailed wording lives in `text/health.ts`.
  health: {
    title: 'Chapter health',
  },
  // A member's profile in one chapter: the step before Home on their first sign-in there, and
  // their profile page afterwards. The two share a form.
  profile: {
    welcome: (chapter?: string) => (chapter ? `Welcome to ${chapter}` : 'Welcome'),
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
  // A chapter's people, for its members. Detailed wording lives in `text/people.ts`.
  people: {
    title: 'People',
    registration: (reference: string) => `Registration ${reference}`,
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
