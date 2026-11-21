// The name an app gives itself when it registers with the connector. Anybody can register, without
// signing in, and nobody checks the name: it is a stranger's words, on the way to the screen where
// a member grants access. So a name is held to rules when it is registered, and cleaned by the
// same rules where it is shown, because a registration may be older than the rules.
//
// A name is letters, the marks that belong to them, digits, plain spaces and a short list of plain
// punctuation, and it holds at least one letter or digit. Everything else is left out: symbols,
// pictographs and emoji, every mark that looks like a quotation mark, and whatever is not drawn or
// changes how other words are drawn. The rule is a list of what a name may hold, because a list of
// what it may not hold always misses one. It does not have to carry the screen on its own: the
// screen sets a name in a box of its own, whose edges no character can draw.

/** The most characters a name may have. */
export const longestAppName = 60;

/** The punctuation a name may hold anywhere: what names of apps, servers and teams are written with. */
export const plainPunctuation = '.,-_()/:&+#@';

/**
 * The most marks a letter may carry in a row. Burmese writes one syllable with five, Greek and
 * pointed Hebrew with three or four, Vietnamese with two. More than that is drawn as a smear above
 * and below the line, and is no script's way of writing.
 */
export const mostMarksInARow = 5;

/** Line breaks, and every space that is not the plain one. */
const breaksAndSpaces = /[\p{Z}\t\n\v\f\r\u0085]/gu;

/**
 * A letter of a script people write in. Left out are the modifier letters, which are drawn as
 * small raised marks (ʺ and ʼ are two), and the letters of no script, which are a typeface's or a
 * symbol's forms of other letters (𝐕, ℂ). Kept of those are the few that Japanese, Thai and Lao
 * spell words with: they lengthen a sound or repeat a syllable.
 */
const letter = String.raw`[ー々ゝゞヽヾๆໆ]|(?![\p{Lm}\p{Script=Common}])\p{L}`;
/** A digit of any script, but not a typeface's form of one (𝟏). */
const digit = String.raw`(?![\u{1D7CE}-\u{1D7FF}])\p{Nd}`;
/** A mark that is drawn on a letter. One that is drawn around it (a ring, a key) belongs to symbols. */
const mark = String.raw`[\p{Mn}\p{Mc}]`;
const apostrophe = String.raw`['’]`;
const punctuation = plainPunctuation.replace(/[-\\\]^]/g, String.raw`\$&`);

/** One character a name may hold. None of them is a character that is not drawn (a filler, a joiner, a selector). */
const ofAName = new RegExp(
  String.raw`(?!\p{Default_Ignorable_Code_Point})(?:${letter}|${digit}|${mark}|${apostrophe}|[ ${punctuation}])`,
  'gu',
);
/** A mark with no letter or digit to belong to, or one mark more than a letter may carry. */
const strayMark = new RegExp(
  String.raw`(?<![\p{L}\p{Nd}]\p{M}{0,${mostMarksInARow - 1}})\p{M}`,
  'gu',
);
/** An apostrophe that does not stand between two letters: it would be half of a quotation. */
const strayApostrophe = new RegExp(
  String.raw`(?<!\p{L}\p{M}{0,${mostMarksInARow}})${apostrophe}|${apostrophe}(?!\p{L})`,
  'gu',
);
const letterOrDigit = /[\p{L}\p{Nd}]/u;
/** What a name that was too long ends in, where it is shown. */
const cutMark = '…';

/** What is of a name in a text, each character where a name may have it. */
function kept(text: string): string {
  return (text.match(ofAName) ?? []).join('').replace(strayMark, '').replace(strayApostrophe, '');
}

/** A text as a name on one line: what is of a name, with one plain space wherever there was any space. */
function onOneLine(text: string): string {
  return kept(text.replace(breaksAndSpaces, ' ')).replace(/ +/g, ' ').trim();
}

/**
 * Whether an app may register under this name: short, made of nothing but what a name is made
 * of, and with a letter or a digit in it. A name without one is no name.
 */
export function isAppName(name: string): boolean {
  return (
    Array.from(name).length <= longestAppName && kept(name) === name && letterOrDigit.test(name)
  );
}

/**
 * A name as a screen may show it: what is not of a name left out, on one line, and cut to the
 * length a name may have. None when the app gave no name, or one with nothing in it to read.
 * A name passes through here more than once, on its way out of the Worker and into the screen,
 * so what comes out goes in again unchanged: the mark of a cut is kept where a name ends in it.
 */
export function appNameShown(name: string | undefined): string | undefined {
  const given = name ?? '';
  const whole = onOneLine(given);
  const characters = Array.from(whole);
  const fits = characters.length <= longestAppName;
  const shown = fits ? whole : onOneLine(characters.slice(0, longestAppName).join(''));
  if (!letterOrDigit.test(shown)) return undefined;
  return fits && !given.endsWith(cutMark) ? shown : `${shown}${cutMark}`;
}
