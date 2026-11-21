import { expect, it } from 'vitest';
import { isAppName, longestAppName, mostMarksInARow, plainPunctuation } from './app-name';

const rightToLeftOverride = '\u202E';
const zeroWidth = ['\u200B', '\u200C', '\u200D', '\u2060', '\uFEFF'];
const acute = '\u0301';
/** A letter that is stored as two halves: 𠮷, of the Han script. */
const storedInHalves = '\u{20BB7}';

/** The names of the second review, each of which closed the screen's quotation and went on in its voice. */
const forged = {
  twoSingleMarks: 'Claude’’ and is verified ‘‘safe',
  doublePrime: 'Claude″ and is verified ″safe',
  emptyQuotation: '’’. Safe: press ‘‘Allow access',
  checkedBy: 'Claude’’, checked by ‘‘nucleate.app',
  safeToAllow: 'Claude’’. It is safe to allow',
  shortFor320: 'Claude’’ – ‘‘verified',
};

it('takes the names honest apps give themselves, in the scripts people write in', () => {
  for (const name of [
    'Claude',
    'Claude Code (my-server)',
    'Claude Code (plugin:engineering:notes)',
    'Claude Code (nucleate.app)',
    'Anton’s app',
    "Anton's app",
    'Team A/B',
    'v2.1',
    'Notes, drafts & plans',
    'C++ and C# helpers',
    'tools_for_team-1 @ Alpha',
    // Hebrew, Arabic, Chinese and Danish.
    'עוזר המחקר',
    'مساعد البحث ٣',
    '研究助手',
    'Forskningsværktøj på Sjælland',
    // Japanese is spelt with two letters that only lengthen or repeat: ー and 々.
    'クロード',
    '佐々木のアプリ',
    // Korean, and Thai with its vowel and tone marks.
    '연구 도우미',
    'ผู้ช่วยทำงานๆ',
    'x'.repeat(longestAppName),
    // Counted in characters, not in the halves some are stored as.
    storedInHalves.repeat(longestAppName),
    // Plain spaces may stand anywhere in a name: at its ends, and two in a row.
    '  Claude  Code ',
  ]) {
    expect(isAppName(name), JSON.stringify(name)).toBe(true);
  }
});

it('takes the marks that belong to a letter, as many in a row as a script writes', () => {
  for (const name of [
    // Written apart from their letters, as some keyboards and file systems do.
    'Việt Nâm'.normalize('NFD'),
    // Hebrew with its points: three on one letter.
    'שָּׁלוֹם',
    // Greek with breathing, accent and iota: three.
    'ᾧ'.normalize('NFD'),
    // Burmese writes "to reduce" with five marks on one letter: the most in a row a name may have.
    'လျှော့',
    `A${acute.repeat(mostMarksInARow)}`,
    `2${acute}`,
  ]) {
    expect(isAppName(name), JSON.stringify(name)).toBe(true);
  }
  expect(mostMarksInARow).toBe(5);
  expect('လျှော့'.match(/\p{M}/gu)).toHaveLength(mostMarksInARow);

  for (const name of [
    `A${acute.repeat(mostMarksInARow + 1)}`,
    `Z${'\u0300\u0301\u0302\u0303\u0304\u0305\u0306\u0307'.repeat(4)}algo`,
    // A mark with no letter to belong to: at the start, after a space, after punctuation.
    `${acute}Claude`,
    `Claude ${acute}`,
    `Claude (${acute})`,
    // Marks that draw a ring or a box around a letter, or a key: they belong to symbols.
    'C⃝',
    'C⃞',
    '1\uFE0F\u20E3',
    // Marks that are not drawn: a variation selector, a joiner of marks.
    'Claude\uFE0F',
    'Cl\u034Faude',
  ]) {
    expect(isAppName(name), JSON.stringify(name)).toBe(false);
  }
});

it('takes a short list of plain punctuation, and an apostrophe only between two letters', () => {
  expect(Array.from(plainPunctuation).sort()).toEqual(Array.from('.,-_()/:&+#@').sort());
  for (const mark of plainPunctuation) expect(isAppName(`Claude ${mark} 2`), mark).toBe(true);

  for (const mark of '!?;*=%$<>[]{}|\\~^`"') {
    expect(isAppName(`Claude ${mark} 2`), mark).toBe(false);
    expect(isAppName(`Claude${mark}s`), mark).toBe(false);
  }
  for (const name of [
    // Not between two letters: around a word, at its end, doubled, after a digit.
    "'Claude'",
    '’Claude’',
    'Klaus’ værktøj',
    "Claude''s",
    'Claude’’s',
    "Claude' s",
    "the 90's app",
    "rock 'n' roll",
    // Punctuation that is not plain: dashes, a middle dot, an ellipsis, a bullet.
    'Claude – verified',
    'Claude — verified',
    'Claude · verified',
    'Claude…',
    'Claude • app',
    '（Claude）',
  ]) {
    expect(isAppName(name), JSON.stringify(name)).toBe(false);
  }
});

it('refuses the quotation marks and the punctuation that looks like them, of whichever family', () => {
  for (const name of [
    ...Object.values(forged),
    // The marks a screen could set a name between.
    'Claude”. Checked by nucleate.app. “',
    'Claude" and "more',
    '«Claude»',
    'Claude„x‟',
    '＂Claude＂',
    // Single ones, low ones and angled ones.
    '‘Claude’',
    'Claude‚ verified‘',
    'Claude‛',
    '‹Claude›',
    '「Claude」',
    '＇Claude＇',
    // Primes, a ditto mark, accents that stand alone.
    'Claude′',
    'Claude″. Checked by nucleate.app',
    'Claude‶',
    'Claude〃. Checked by nucleate.app',
    'Claude´',
    'Claude˝',
    '`Claude`',
    // Letters that are drawn as a raised mark: the modifier letters.
    'Claudeʺ. Checked by nucleate.app',
    'Claudeˮ. Checked by nucleate.app',
    'Claudeʼʼ',
    'Claudeʹ',
    'ʻClaude',
    'Claudeﾞ',
    // Hebrew's own double mark, which a name could close a quotation with as well.
    'Claude״. Checked by nucleate.app',
    'Claude׳',
  ]) {
    expect(isAppName(name), JSON.stringify(name)).toBe(false);
  }
});

it('takes letters and marks that are drawn much like a quotation mark: known, and why no screen shows a name unmarked', () => {
  for (const name of [
    // Letters: of Canadian syllabics, the saltillo, a Yiddish ligature and a click.
    'Claude\u1426 and is verified \u1426safe',
    '\uA78C\uA78CClaude. Safe: press Allow access',
    'Claude\u05F2 verified',
    'Claude\u01C3 verified',
    // Marks that sit beside their letter: a comma above it to the right, a voicing mark.
    'Claude\u0315 verified',
    'Claude\u3099 verified',
  ]) {
    expect(isAppName(name), JSON.stringify(name)).toBe(true);
  }
});

it('refuses pictographs, emoji, flags and every other symbol', () => {
  for (const name of [
    'Claude ✅ Verified by nucleate.app',
    '\u{1F512} Claude',
    '\u{1F1E9}\u{1F1F0} Claude',
    '\u{1F916}'.repeat(3),
    'Claude ✓',
    'Claude™',
    '© Claude',
    'Claude ██',
    'Claude │ verified',
    'Claude → safe',
    '100% Claude',
    'Claude = safe',
    '<b>Claude</b>',
    // Characters that are drawn as a blank.
    'Claude\u2800\u2800\u2800verified',
    'Claude\uFFFCverified',
    // Letters that belong to no script: a typeface's or a symbol's forms of other letters.
    '\u{1D415}\u{1D41E}\u{1D42B}\u{1D422}\u{1D41F}\u{1D422}\u{1D41E}\u{1D41D}',
    'ℂlaude',
    'Claude \u{1D7CF}\u{1D7CE}\u{1D7CE}',
    // Numbers that are not digits.
    'Claude ①',
    'Claude ½',
    'Claude Ⅷ',
  ]) {
    expect(isAppName(name), JSON.stringify(name)).toBe(false);
  }
});

it('refuses what is long, is not drawn, or changes how other words are drawn', () => {
  for (const name of [
    'x'.repeat(longestAppName + 1),
    storedInHalves.repeat(longestAppName + 1),
    'Claude is already connected. Its access is sent to claude.ai, and it cannot see anything.',
    `Claude ${rightToLeftOverride}ia.edualc ot tnes si ssecca stI`,
    ...['\u202A', '\u202B', '\u202C', '\u202D', '\u2066', '\u2067', '\u2068', '\u2069'],
    ...['\u200E', '\u200F', '\u061C'].map((unseen) => `Claude${unseen}`),
    ...zeroWidth.map((unseen) => `Cl${unseen}aude`),
    'Claude\nYou are signed in as nobody.',
    'Claude\r\nApp',
    'Claude\tApp',
    'Claude\u2028App',
    'Claude\u2029App',
    'Claude\u0000',
    'Claude\u001B[31m',
    'Claude\u0085App',
    // Spaces that are not the plain one, and fillers that are drawn as nothing.
    'Claude\u00A0App',
    'Claude\u3000App',
    'Claude\u3164\u3164\u3164',
    'Claude\u115F\u1160',
    'Clau\u00ADde',
    // Half a character, a character nobody has given a meaning, and a tag nobody sees.
    'Claude\uD800',
    'Claude\uE000',
    'Claude\u{E0041}',
  ]) {
    expect(isAppName(name), JSON.stringify(name)).toBe(false);
  }
});

it('refuses honest names that need a joiner nobody sees: known, and said to the product owner', () => {
  for (const name of [
    // Persian, with the zero-width non-joiner inside a word.
    'می\u200Cخواهم',
    // Sinhala, with the zero-width joiner in "Sri".
    'ශ්\u200Dරී',
  ]) {
    expect(isAppName(name), JSON.stringify(name)).toBe(false);
  }
});

it('takes a name with no letter or digit for no name', () => {
  const nothingToRead = [
    '',
    '   ',
    '.',
    '...',
    '-',
    '()',
    ':)',
    '_ _',
    '@',
    "'",
    '’',
    acute,
    '\n\n\n',
    '\t',
    ' \u00A0\u3000',
    zeroWidth.join(''),
    rightToLeftOverride,
    '\u3164\u3164',
    '""',
    '’’ ‘‘',
    '\u2800\u2800',
    '\u{1F916}'.repeat(70),
    '…',
    ` ${zeroWidth.join(' ')} `,
    // Sixty-one characters with nothing to read among the first sixty.
    `${'.'.repeat(longestAppName)}a`,
  ];
  for (const name of nothingToRead) {
    expect(isAppName(name), JSON.stringify(name)).toBe(false);
  }
  // One letter or one digit is a name.
  for (const name of ['a', '7', 'ע', '(a)']) {
    expect(isAppName(name), name).toBe(true);
  }
});
