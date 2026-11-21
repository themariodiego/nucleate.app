// The name an app gives itself when it registers with the connector. Anybody can register, without
// signing in, and nobody checks the name: it is a stranger's words. So no screen shows it, and the
// Worker hands it to no browser: the consent screen says only what is checked (docs/DESIGN.md,
// section 5). A name is still held to a rule when it is registered, so that what is stored is fit
// for the day a screen shows names again (a list of connected apps, Epic 11).
//
// A name is letters, the marks that belong to them, digits, plain spaces and a short list of plain
// punctuation, and it holds at least one letter or digit. Everything else is refused: symbols,
// pictographs and emoji, the quotation marks and the punctuation that looks like them, and whatever
// is not drawn or changes how other words are drawn. The rule is a list of what a name may hold,
// because a list of what it may not hold always misses one. It cannot carry a screen on its own
// all the same: a few letters and marks that it lets through are drawn much like a quotation mark
// (ᐦ and ꞌ are two), so a screen that shows a name has to mark it as the app's own claim itself.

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

/** What is of a name in a text, each character where a name may have it. */
function kept(text: string): string {
  return (text.match(ofAName) ?? []).join('').replace(strayMark, '').replace(strayApostrophe, '');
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
