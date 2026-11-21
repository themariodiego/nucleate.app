/** Every string a person reads, in one place, so the words can be reviewed and translated together. */
export const text = {
  logo: 'Nucleate',
  signIn: {
    title: 'Sign in to your chapter',
    // "Sign-in" opens its sentence, so a line never has to break at its hyphen.
    notSwitchedOn: 'Sign-in links are not switched on yet.',
    email: 'Email',
    send: 'Email me a sign-in link',
    nothingSent: 'Nothing was sent.',
  },
  home: {
    title: 'Home',
    signedInAs: (name: string, role: string, chapter: string) =>
      `You are signed in as ${name}, ${role} of ${chapter}.`,
    toCome: 'Your tasks, your week and the feed will be here.',
    signOut: 'Sign out',
    stillSignedIn: 'You are still signed in. Try again.',
    noChapterHere: 'There is no chapter here for you.',
    checkAddress: 'Check the address, or go to the chapter you belong to.',
    toYourChapter: 'Go to your chapter',
  },
  // A role as it stands in a sentence about one person.
  role: { lead: 'a lead', coordinator: 'a coordinator', member: 'a member' },
  // Where an app such as Claude sends a person to approve its access. The heading is the product's
  // own words and nothing else. The name an app gives itself is checked by nobody, so it is shown
  // as the app's own claim: after these words, alone in a tag, and nothing of the screen after it.
  // No quotation mark and no full stop here: a name could imitate either, and go on in our voice.
  connector: {
    title: 'An app asks to see who you are',
    callsItself: 'It calls itself',
    noName: 'It does not give a name.',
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
    failed: 'This screen could not be loaded.',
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
