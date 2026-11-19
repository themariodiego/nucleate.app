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
