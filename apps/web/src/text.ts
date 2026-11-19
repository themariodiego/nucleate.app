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
  toast: {
    undo: 'Undo',
    // The key that moves the keyboard to Undo: its name as a key press carries it and as a person reads it.
    key: 'F8',
    // Read out between the message and Undo: "Task given back. Press F8 for Undo".
    pressKeyFor: 'Press F8 for',
  },
} as const;
