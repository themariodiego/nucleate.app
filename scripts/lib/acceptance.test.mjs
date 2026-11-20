import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import {
  branchOf,
  epicOf,
  followUpOf,
  followUpWords,
  openingLink,
  sentBack,
  startsAsSendBack,
  wroteIn,
  wroteLine,
} from './acceptance.mjs';

test.each([
  ['epic/1-foundations', 1],
  ['epic/12-install-release-and-trust', 12],
  ['story/na-17', undefined],
  ['chore/epic/1-tidy', undefined],
  ['main', undefined],
  ['epic/foundations', undefined],
])('the branch %s belongs to epic %s', (branch, epic) => {
  expect(epicOf(branch)).toBe(epic);
});

test.each([
  ['send back NA-17: The video stops early.', 'NA-17', 'The video stops early.'],
  [
    '  Send back na-17 :  Two things.\n\n1. The logo.\n2. The link.  ',
    'NA-17',
    'Two things.\n\n1. The logo.\n2. The link.',
  ],
  ['send back NA-13: see https://example.org/a:b', 'NA-13', 'see https://example.org/a:b'],
])('%j returns %s with its reason', (comment, key, reason) => {
  expect(sentBack(comment)).toEqual({ key, reason });
});

test.each([
  'Looks good so far.',
  'send back NA-17',
  'send back NA-17:',
  'send back NA-17:   ',
  'send back: the logo is cut off',
  'Please send back NA-17: the logo is cut off',
  'send back 17: the logo is cut off',
  '',
])('%j is no command to return a story', (comment) => {
  expect(sentBack(comment)).toBeUndefined();
});

test.each([
  ['send back NA-17: The video stops early.', true],
  ['  Send back', true],
  ['send back: the logo is cut off', true],
  ['Please send back NA-17: the logo is cut off', false],
  ['send backwards', false],
  ['Looks good so far.', false],
])('%j starts as the command that returns a story does: %s', (comment, starts) => {
  expect(startsAsSendBack(comment)).toBe(starts);
});

test('the one branch of an epic is its number and its title in small letters and dashes', () => {
  expect(branchOf({ number: 1, title: 'Foundations' })).toBe('epic/1-foundations');
  expect(branchOf({ number: 8, title: 'XP, ranks and perks' })).toBe('epic/8-xp-ranks-and-perks');
});

test('every epic of the real board has the branch that its heading in docs/epics/ links to', () => {
  /** @type {unknown} */
  const board = JSON.parse(
    readFileSync(new URL('../../docs/tracker/board.json', import.meta.url), 'utf8'),
  );
  const { items } =
    /** @type {{ items: { type: string, number: number, title: string, source: string }[] }} */ (
      board
    );
  const epics = items.filter(({ type }) => type === 'Epic');

  expect(epics).toHaveLength(12);
  for (const epic of epics) {
    // `docs/epics/nucleate-app-epics.md#epic-1-foundations` is the branch `epic/1-foundations`.
    expect(branchOf(epic)).toBe(epic.source.split('#')[1]?.replace('epic-', 'epic/'));
    expect(epicOf(branchOf(epic))).toBe(epic.number);
  }
});

test('the branch this runs on, when it is an epic’s, is the one branch of its epic', () => {
  // A merge accepts from that branch alone. An epic branch of another name would be found out at
  // the product owner's merge, when nothing can be renamed any more: so the checks of its pull
  // request fail here first. GitHub names the branch of a pull request; elsewhere git does.
  const repository = new URL('../..', import.meta.url);
  const named = process.env.GITHUB_HEAD_REF;
  const branch =
    named === undefined || named === ''
      ? execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
          cwd: repository,
          encoding: 'utf8',
        }).trim()
      : named;
  const number = epicOf(branch);
  if (number === undefined) return;
  /** @type {unknown} */
  const board = JSON.parse(readFileSync(new URL('docs/tracker/board.json', repository), 'utf8'));
  const { items } = /** @type {{ items: { type: string, number: number, title: string }[] }} */ (
    board
  );
  const epic = items.find((item) => item.type === 'Epic' && item.number === number);

  expect(branch).toBe(epic ? branchOf(epic) : `the branch of an epic that the board has`);
});

test('the board’s change after a merge waits on a branch that is no epic’s: nothing deploys from it and no merge of it accepts', () => {
  expect(followUpOf({ epic: 1 })).toBe('accept/epic-1');
  expect(followUpOf({ key: 'NA-14' })).toBe('return/na-14');
  for (const branch of [followUpOf({ epic: 1 }), followUpOf({ key: 'NA-14' })]) {
    expect(branch).not.toMatch(/^epic\//);
    expect(epicOf(branch)).toBeUndefined();
  }
});

test('what was done is said in one line that names the branch it was written to', () => {
  const one = wroteLine({ epic: 1, keys: ['NA-3'] }, 'demo-owner', 'accept/epic-1');
  const three = wroteLine(
    { epic: 2, keys: ['NA-7', 'NA-8', 'NA-9'] },
    'demo-owner',
    'accept/epic-2',
  );
  const returned = wroteLine({ key: 'NA-3' }, 'demo-owner', 'return/na-3');

  expect(one).toBe(
    'Epic 1: NA-3 is Done under the name of demo-owner, on the branch accept/epic-1.',
  );
  expect(three).toBe(
    'Epic 2: NA-7, NA-8 and NA-9 are Done under the name of demo-owner, on the branch accept/epic-2.',
  );
  expect(returned).toBe(
    'NA-3 is back In Progress, as demo-owner asked, on the branch return/na-3.',
  );
  expect([one, three, returned].map((line) => wroteIn(line)?.branch)).toEqual([
    'accept/epic-1',
    'accept/epic-2',
    'return/na-3',
  ]);
  expect(wroteIn('No story of Epic 1 waits for acceptance. Nothing changed.')).toBeUndefined();
});

test('the line is read back with the name it was written under, and as anyone may see it: with the name left out', () => {
  const accepted = wroteLine({ epic: 1, keys: ['NA-3', 'NA-4'] }, 'demo-owner', 'accept/epic-1');
  const returned = wroteLine({ key: 'NA-3' }, 'demo-owner', 'return/na-3');

  expect(wroteIn(accepted)).toEqual({
    branch: 'accept/epic-1',
    by: 'demo-owner',
    unnamed:
      'Epic 1: NA-3 and NA-4 are Done under the name of the person who merged, on the branch accept/epic-1.',
  });
  expect(wroteIn(returned)).toEqual({
    branch: 'return/na-3',
    by: 'demo-owner',
    unnamed:
      'NA-3 is back In Progress, as the person who commented asked, on the branch return/na-3.',
  });
  // A name on GitHub is a login. Whatever it is, nothing of it is left in what is shown.
  for (const login of ['demo-owner', 'a', 'Demo-Owner-2', 'the', 'merged']) {
    const accepts = (/** @type {string} */ by) =>
      wroteIn(wroteLine({ epic: 12, keys: ['NA-90'] }, by, 'accept/epic-12'));
    const returns = (/** @type {string} */ by) =>
      wroteIn(wroteLine({ key: 'NA-90' }, by, 'epic/12-install-release-and-trust'));
    for (const read of [accepts, returns]) {
      expect(read(login)?.by).toBe(login);
      expect(read(login)?.unnamed).toBe(read('somebody-else')?.unnamed);
    }
  }
});

test('a line that names nobody is not a line of what was done under a person’s name', () => {
  expect(
    wroteIn('Epic 1: NA-3 is Done under the name of , on the branch accept/epic-1.'),
  ).toBeUndefined();
  expect(
    wroteIn('NA-3 is back In Progress, as  asked, on the branch return/na-3.'),
  ).toBeUndefined();
  expect(wroteIn('Epic 1: NA-3 is Done, on the branch accept/epic-1.')).toBeUndefined();
});

test('the product owner is told what waits and given one link that opens its pull request, filled in', () => {
  const link = openingLink({
    repository: 'https://github.example/demo/nucleate.app',
    into: 'main',
    from: 'accept/epic-1',
    title: 'Accept the stories of Epic 1',
    body: 'NA-3 & NA-4 are Done.',
  });

  expect(link).toBe(
    'https://github.example/demo/nucleate.app/compare/main...accept/epic-1?quick_pull=1&title=Accept+the+stories+of+Epic+1&body=NA-3+%26+NA-4+are+Done.',
  );
  const wrote = 'Epic 1: NA-3 is Done under the name of demo-owner, on the branch accept/epic-1.';
  const words = followUpWords({ wrote, link, into: 'main' });
  // First what is left to press, then the two presses, then what was done and why it waits.
  expect(words.split('\n')).toEqual([
    '**Two presses are left: the board’s change is not on `main` yet.**',
    '',
    `1. [Open its pull request](${link}) and press **Create pull request**.`,
    '2. When its check is green, press **Merge pull request**.',
    '',
    `${wrote} After the second press the board on \`main\` says so too: \`main\` takes nothing but a pull request that you open.`,
  ]);
});

test('a reader who stops at the bold first line does not believe he is finished', () => {
  const said = { link: 'https://github.example/demo/nucleate.app/compare/main...x', into: 'main' };
  for (const wrote of [
    wroteLine({ epic: 1, keys: ['NA-3', 'NA-4'] }, 'demo-owner', 'accept/epic-1'),
    wroteLine({ key: 'NA-3' }, 'demo-owner', 'return/na-3'),
  ]) {
    const [first = '', ...rest] = followUpWords({ ...said, wrote }).split('\n');
    // The one bold line of the words is the first, and it says what is left, not what is done.
    expect(first).toMatch(/^\*\*Two presses are left: .* not on `main` yet\.\*\*$/);
    expect(first).not.toMatch(/\bDone\b|is back In Progress/);
    expect(rest.filter((line) => line.startsWith('**'))).toEqual([]);
    // What was done comes after the two presses.
    expect(rest.findIndex((line) => line.startsWith(wrote))).toBeGreaterThan(
      rest.findIndex((line) => line.startsWith('2. ')),
    );
  }
});

test('a return that is built on an acceptance that still waits says so last', () => {
  const words = followUpWords({
    wrote: wroteLine({ key: 'NA-3' }, 'demo-owner', 'return/na-3'),
    link: 'https://github.example/demo/nucleate.app/compare/main...return/na-3',
    into: 'main',
    on: 'accept/epic-1',
  });

  expect(words.split('\n').slice(-2)).toEqual([
    '',
    'It is built on the branch accept/epic-1, which still waits: this one pull request brings both.',
  ]);
});
