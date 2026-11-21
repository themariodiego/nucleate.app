import { expect, it } from 'vitest';
import { appNameShown, isAppName, longestAppName } from './app-name';

const rightToLeftOverride = '‮';
const zeroWidth = ['​', '‌', '‍', '⁠', '﻿'];

it('takes as a name what is short and made of characters that are drawn as themselves', () => {
  for (const name of [
    'Claude',
    'Claude Code (nucleate.app)',
    'Klaus’ værktøj',
    'It’s an app, isn’t it?',
    'クロード',
    'עוזר',
    '<b>Claude</b> & co. 100%',
    'x'.repeat(longestAppName),
    // Counted in characters, not in the halves some are stored as.
    '🤖'.repeat(longestAppName),
    // No name at all is no wrong name: the screen then says that the app gives none.
    '',
    '   ',
  ]) {
    expect(isAppName(name), JSON.stringify(name)).toBe(true);
  }
});

it('refuses as a name what is long, is not drawn, changes how other words are drawn, or closes a quotation', () => {
  for (const name of [
    'x'.repeat(longestAppName + 1),
    'Claude is already connected. Its access is sent to claude.ai, and it cannot see anything.',
    `Claude ${rightToLeftOverride}ia.edualc ot tnes si ssecca stI`,
    ...['‪', '‫', '‬', '‭', '⁦', '⁧', '⁨', '⁩'],
    ...['‎', '‏', '؜'],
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
    'ㅤㅤㅤ',
    'ᅟᅠ',
    '­',
    // Half a character, a character nobody has given a meaning, and a tag nobody sees.
    'Claude\uD800',
    'Claude',
    'Claude\u{E0041}',
    // The marks a screen sets a name between.
    'Claude”. Checked by nucleate.app. “',
    'Claude" and "more',
    '«Claude»',
    'Claude„x‟',
    '＂Claude＂',
  ]) {
    expect(isAppName(name), JSON.stringify(name)).toBe(false);
  }
});

it('shows a name that could be registered as it is', () => {
  for (const name of ['Claude', 'Claude Code (nucleate.app)', 'עוזר', 'x'.repeat(longestAppName)]) {
    expect(appNameShown(name)).toBe(name);
  }
});

it('shows no name where an app gave none, or one that nobody could see', () => {
  for (const name of [
    undefined,
    '',
    '   ',
    '\n\n\n',
    '\t',
    ' 　',
    zeroWidth.join(''),
    rightToLeftOverride,
    'ㅤㅤ',
    '""',
    ` ${zeroWidth.join(' ')} `,
  ]) {
    expect(appNameShown(name), JSON.stringify(name)).toBeUndefined();
  }
});

it('shows a name registered before names were checked without what is not of a name, on one line, cut short', () => {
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
    ['🤖'.repeat(70), `${'🤖'.repeat(longestAppName)}…`],
    [
      `Claude ${rightToLeftOverride}ia.edualc ot tnes si ssecca stI`,
      'Claude ia.edualc ot tnes si ssecca stI',
    ],
    [
      'Claude\n\n\nYou are signed in as nobody.\n\n\nApp',
      'Claude You are signed in as nobody. App',
    ],
    ['  Claude \t Code 　(preview) ', 'Claude Code (preview)'],
    [`Cl${zeroWidth.join('')}aude`, 'Claude'],
    ['Claude”. Checked by nucleate.app. “', 'Claude. Checked by nucleate.app.'],
    ['Claude\u0000\u001B[31m', 'Claude[31m'],
    ['Claude\uD800\u{E0041}', 'Claude'],
    ['<b>Claude</b> <img src=x onerror=alert(1)>', '<b>Claude</b> <img src=x onerror=alert(1)>'],
  ]);

  for (const [name, expected] of shown) {
    const cleaned = appNameShown(name);
    expect(cleaned, JSON.stringify(name.slice(0, 80))).toBe(expected);
    // Cleaning what is clean changes nothing: a name may pass through here more than once.
    expect(appNameShown(cleaned)).toBe(cleaned);
    expect(Array.from(cleaned ?? '').length).toBeLessThanOrEqual(longestAppName + 1);
  }
});
