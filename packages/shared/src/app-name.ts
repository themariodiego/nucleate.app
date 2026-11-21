// The name an app gives itself when it registers with the connector. Anybody can register, without
// signing in, and nobody checks the name: it is a stranger's words, on the way to the screen where
// a member grants access. So a name is held to rules when it is registered, and cleaned by the
// same rules where it is shown, because a registration may be older than the rules.

/** The most characters a name may have. */
export const longestAppName = 60;

/** Line breaks, and every space that is not the plain one. */
const breaksAndSpaces = /[\p{Z}\t\n\v\f\r\u0085]/gu;

/**
 * What a name is not made of. A name is letters, their marks, digits, punctuation, symbols and
 * the plain space. Left out are the characters that are not drawn (controls, zero-width and other
 * format characters, fillers), those that change the direction of the words after them, and the
 * double quotation marks, between which a screen sets the name: a name cannot close them itself.
 */
const notOfAName =
  /[^\p{L}\p{M}\p{N}\p{P}\p{S} ]|\p{Default_Ignorable_Code_Point}|["«»“-‟❝❞⹂〝-〟＂]/gu;

/** Whether an app may register under this name: short, and made of nothing but what a name is made of. */
export function isAppName(name: string): boolean {
  return Array.from(name).length <= longestAppName && name.replace(notOfAName, '') === name;
}

/**
 * A name as a screen may show it: what is not of a name left out, on one line, and cut to the
 * length a name may have. None when the app gave no name, or one with nothing in it to see.
 */
export function appNameShown(name: string | undefined): string | undefined {
  const clean = (name ?? '')
    .replace(breaksAndSpaces, ' ')
    .replace(notOfAName, '')
    .replace(/ +/g, ' ')
    .trim();
  if (!clean) return undefined;
  const characters = Array.from(clean);
  if (characters.length <= longestAppName) return clean;
  return `${characters.slice(0, longestAppName).join('').trimEnd()}…`;
}
