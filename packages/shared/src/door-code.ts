// The form of the code that opens the preview's demo page (answer A18, question Q44). A deploy
// makes a code of this form and the Worker's door takes no other, so both read the form here: a
// code that somebody made by hand, short or easy to guess, opens nothing.

/** Thirty-two digits and small letters, without the letters taken for a digit or for each other: i, l, o, u. */
export const doorCodeSymbols = '0123456789abcdefghjkmnpqrstvwxyz';

const group = `[${doorCodeSymbols}]{4}`;
const form = new RegExp(`^${group}-${group}-${group}$`);

/** Whether a text has the form of a door code: twelve of the symbols in three groups of four, as in `k7mq-x2vd-9hpn`. */
export const isDoorCode = (text: unknown): text is string =>
  typeof text === 'string' && form.test(text);
