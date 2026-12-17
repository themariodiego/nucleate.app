/**
 * Wording for chapter invitations and invitation links (story 2.3), exported through the shared
 * product catalogue (`src/text.ts`) so that it loads only with the invitation screens.
 */
export const invitationLinkWords = {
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
  // Confirmation step so email link scanners cannot burn a one-time invitation on page load (Q48).
  confirmTitle: 'Accept your invitation',
  confirmSays: 'Press Accept invitation to join your chapter workspace.',
  confirmAction: 'Accept invitation',
} as const;

export const invitationWords = {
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
    if (rows === waiting) return `${more} here: choose ${roles} and press Send invitations again.`;
    if (rows === 0) return `${more} in the field: press Enter to choose ${roles}.`;
    const forRows = rows === 1 ? 'a role for the one' : `roles for the ${rows}`;
    return `${more}. Choose ${forRows} below and press Send invitations again.`;
  },
  noneSent: 'Nothing was sent. Check the list.',
  // No answer came: the server may have sent them all the same. The list below is asked anew.
  notSent: 'No answer. Check the list below.',
  tooManyRequests: 'Too many requests. Try later.',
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
} as const;
