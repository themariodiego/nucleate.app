/**
 * Every string a person reads, in one place, so the words can be reviewed and translated together.
 * A heading is a title and ends without a full stop; the sentences under it end with one.
 */
export const text = {
  logo: 'Nucleate',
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
    worksOnce:
      'An invitation works once, within 14 days. Ask a lead of your chapter to send a new one.',
    toSignIn: 'Go to sign in',
    // Somebody who is in another chapter already: a member now, and not signed in by the invitation.
    joined: (chapter: string) => `You are now a member of ${chapter}`,
    signInToOpen: (chapter: string) =>
      `You already have an account, so the invitation did not sign you in. Sign in with your email to open ${chapter}.`,
  },
  home: {
    title: 'Home',
    signedInAs: (name: string, role: string, chapter: string) =>
      `You are signed in as ${name}, ${role} of ${chapter}.`,
    toCome: 'Your tasks, your week and the feed will be here.',
    signOut: 'Sign out',
    stillSignedIn: 'You are still signed in. Try again.',
    noChapterHere: 'There is no chapter here for you',
    checkAddress: 'Check the address, or go to the chapter you belong to.',
    toYourChapter: 'Go to your chapter',
  },
  // A role as it stands in a sentence about one person.
  role: { lead: 'a lead', coordinator: 'a coordinator', member: 'a member' },
  // Where an app such as Claude sends a person to approve its access. That screen's words are here,
  // but for two of `home`'s: who is signed in, and the way to one's chapter. Every one is the
  // product's own: the screen says only what is checked. The name an app gives itself is checked
  // by nobody, so the screen has no words for one (docs/DESIGN.md, section 5).
  connector: {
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
  },
  toast: {
    undo: 'Undo',
    // The key that moves the keyboard to Undo: its name as a key press carries it and as a person reads it.
    key: 'F8',
    // Read out between the message and Undo: "Task given back. Press F8 for Undo".
    pressKeyFor: 'Press F8 for',
  },
} as const;
