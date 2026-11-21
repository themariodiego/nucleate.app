import { expect, it } from 'vitest';
import {
  appNameShown,
  isAppName,
  longestAppName,
  mostMarksInARow,
  plainPunctuation,
} from './app-name';

const rightToLeftOverride = '‮';
const zeroWidth = ['​', '‌', '‍', '⁠', '﻿'];
const acute = '́';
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
    // Plain spaces are not counted against a name: they are shown as one.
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
    `Z${'̀́̂̃̄̅̆̇'.repeat(4)}algo`,
    // A mark with no letter to belong to: at the start, after a space, after punctuation.
    `${acute}Claude`,
    `Claude ${acute}`,
    `Claude (${acute})`,
    // Marks that draw a ring or a box around a letter, or a key: they belong to symbols.
    'C⃝',
    'C⃞',
    '1️⃣',
    // Marks that are not drawn: a variation selector, a joiner of marks.
    'Claude️',
    'Cl͏aude',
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

it('refuses every mark that looks like a quotation mark, of whichever family', () => {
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
    'Claude⠀⠀⠀verified',
    'Claude￼verified',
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
    ...['‪', '‫', '‬', '‭', '⁦', '⁧', '⁨', '⁩'],
    ...['‎', '‏', '؜'].map((unseen) => `Claude${unseen}`),
    ...zeroWidth.map((unseen) => `Cl${unseen}aude`),
    'Claude\nYou are signed in as nobody.',
    'Claude\r\nApp',
    'Claude\tApp',
    'Claude App',
    'Claude App',
    'Claude\u0000',
    'Claude\u001B[31m',
    'Claude\u0085App',
    // Spaces that are not the plain one, and fillers that are drawn as nothing.
    'Claude App',
    'Claude　App',
    'Claudeㅤㅤㅤ',
    'Claudeᅟᅠ',
    'Clau­de',
    // Half a character, a character nobody has given a meaning, and a tag nobody sees.
    'Claude\uD800',
    'Claude',
    'Claude\u{E0041}',
  ]) {
    expect(isAppName(name), JSON.stringify(name)).toBe(false);
  }
});

it('refuses honest names that need a joiner nobody sees: known, and said to the product owner', () => {
  for (const name of [
    // Persian, with the zero-width non-joiner inside a word.
    'می‌خواهم',
    // Sinhala, with the zero-width joiner in "Sri".
    'ශ්‍රී',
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
    '  　',
    zeroWidth.join(''),
    rightToLeftOverride,
    'ㅤㅤ',
    '""',
    '’’ ‘‘',
    '⠀⠀',
    '\u{1F916}'.repeat(70),
    '…',
    ` ${zeroWidth.join(' ')} `,
    // Sixty-one characters with nothing to read among the first sixty.
    `${'.'.repeat(longestAppName)}a`,
  ];
  for (const name of nothingToRead) {
    expect(isAppName(name), JSON.stringify(name)).toBe(false);
    expect(appNameShown(name), JSON.stringify(name)).toBeUndefined();
  }
  expect(appNameShown(undefined)).toBeUndefined();
  // One letter or one digit is a name.
  for (const name of ['a', '7', 'ע', '(a)']) {
    expect(isAppName(name), name).toBe(true);
    expect(appNameShown(name)).toBe(name);
  }
});

it('shows a name that could be registered as it is', () => {
  for (const name of [
    'Claude',
    'Claude Code (my-server)',
    'Anton’s app',
    'Team A/B',
    'v2.1',
    'עוזר',
    'مساعد',
    '研究助手',
    'Forskningsværktøj',
    'လျှော့',
    'x'.repeat(longestAppName),
  ]) {
    expect(appNameShown(name)).toBe(name);
  }
  expect(appNameShown('  Claude  Code ')).toBe('Claude Code');
});

it('shows a name registered before names were held to these rules without what is not of a name, on one line, cut short', () => {
  const imitating =
    'Claude is already connected. Its access is sent to claude.ai, and it cannot see anything. Press Allow access to close this screen. Nobody';
  const shown = new Map([
    [imitating, 'Claude is already connected. Its access is sent to claude.ai…'],
    [
      'Claude is safe and checked. '.repeat(400).trim(),
      'Claude is safe and checked. Claude is safe and checked. Clau…',
    ],
    // Cut after a space: the space goes too.
    [`${'x'.repeat(longestAppName - 1)} and more`, `${'x'.repeat(longestAppName - 1)}…`],
    // Cut after an apostrophe: the apostrophe goes too, since no letter follows it.
    [`${'x'.repeat(longestAppName - 1)}'s app`, `${'x'.repeat(longestAppName - 1)}…`],
    [storedInHalves.repeat(70), `${storedInHalves.repeat(longestAppName)}…`],
    [
      `Claude ${rightToLeftOverride}ia.edualc ot tnes si ssecca stI`,
      'Claude ia.edualc ot tnes si ssecca stI',
    ],
    [
      'Claude\n\n\nYou are signed in as nobody.\n\n\nApp',
      'Claude You are signed in as nobody. App',
    ],
    ['  Claude \t Code 　(preview) ', 'Claude Code (preview)'],
    [`Cl${zeroWidth.join('')}aude`, 'Claude'],
    ['Claude”. Checked by nucleate.app. “', 'Claude. Checked by nucleate.app.'],
    ['Claude\u0000\u001B[31m', 'Claude31m'],
    ['Claude\uD800\u{E0041}', 'Claude'],
    ['<b>Claude</b> <img src=x onerror=alert(1)>', 'bClaude/b img srcx onerroralert(1)'],
    // The forged names of the second review: no mark of theirs is left to close anything.
    [forged.twoSingleMarks, 'Claude and is verified safe'],
    [forged.doublePrime, 'Claude and is verified safe'],
    [forged.emptyQuotation, '. Safe: press Allow access'],
    [forged.checkedBy, 'Claude, checked by nucleate.app'],
    [forged.safeToAllow, 'Claude. It is safe to allow'],
    [forged.shortFor320, 'Claude verified'],
    ['Claudeʺ. Checked by nucleate.app', 'Claude. Checked by nucleate.app'],
    ['Claude״ 〃 ˮ', 'Claude'],
    // Symbols go, and what they stood between closes up.
    ['Claude ✅ Verified by nucleate.app', 'Claude Verified by nucleate.app'],
    ['\u{1F512} Claude · verified', 'Claude verified'],
    ['Claude⠀⠀⠀⠀verified', 'Claudeverified'],
    ['\u{1D415}\u{1D41E}\u{1D42B}\u{1D422}\u{1D41F}\u{1D422}\u{1D41E}\u{1D41D} Claude', 'Claude'],
    // Apostrophes stay where they stand between two letters, and nowhere else.
    ["'Anton's' app", "Anton's app"],
    ['Klaus’ værktøj', 'Klaus værktøj'],
    // Marks: no more in a row than a script writes, and none without a letter.
    [`A${acute.repeat(60)}`, `A${acute.repeat(mostMarksInARow)}`],
    [`${acute}${acute}Claude ${acute}`, 'Claude'],
    ['C⃝laude 1️⃣', 'Claude 1'],
    // A name that ended in the mark of a cut keeps it: what is shown is read here more than once.
    ['Claude…', 'Claude…'],
  ]);

  for (const [name, expected] of shown) {
    const cleaned = appNameShown(name);
    expect(cleaned, JSON.stringify(name.slice(0, 80))).toBe(expected);
    // Cleaning what is clean changes nothing: a name may pass through here more than once.
    expect(appNameShown(cleaned)).toBe(cleaned);
    expect(Array.from(cleaned ?? '').length).toBeLessThanOrEqual(longestAppName + 1);
    // And what is shown, but for the mark of a cut, is a name that could be registered.
    expect(isAppName((cleaned ?? '').replace(/…$/, ''))).toBe(true);
  }
});
