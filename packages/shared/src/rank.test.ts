import { expect, it } from 'vitest';
import { boardOf, listedOnRank, newSeasonSchema, type Score } from './rank';

/** A member with some XP this week, by name: their id is their name in lower case. */
const scored = (name: string, xp: number): Score => ({
  member: { id: name.toLowerCase(), name, photo: null },
  xp,
});
/** What a board's rows say, in order: place, name and XP. */
const said = (rows: { place: number; member: { name: string }; xp: number }[]) =>
  rows.map(({ place, member, xp }) => `${place} ${member.name} ${xp}`);

const fourteen = [
  ['Ada', 120],
  ['Bo', 110],
  ['Cleo', 100],
  ['Dag', 90],
  ['Eli', 80],
  ['Carl', 70],
  ['Fia', 60],
  ['Gus', 50],
  ['Hal', 40],
  ['Ina', 30],
  ['Jon', 25],
  ['Kai', 20],
  ['Nora', 15],
  ['Liv', 10],
].map(([name, xp]) => scored(String(name), Number(xp)));

it('shows the top ten by XP, then the member’s own place with the one just above and the one just below', () => {
  const board = boardOf(fourteen, 'nora');

  expect(said(board.top)).toEqual([
    '1 Ada 120',
    '2 Bo 110',
    '3 Cleo 100',
    '4 Dag 90',
    '5 Eli 80',
    '6 Carl 70',
    '7 Fia 60',
    '8 Gus 50',
    '9 Hal 40',
    '10 Ina 30',
  ]);
  expect(said(board.around)).toEqual(['12 Kai 20', '13 Nora 15', '14 Liv 10']);
  expect(board).toMatchObject({ place: 13, shared: false });
});

it('keeps the top ten to the first ten places, and the member’s neighbours to a list of their own', () => {
  // Eleventh: the one above is tenth, among the ten, so her list starts with her.
  expect(boardOf(fourteen, 'jon').top).toHaveLength(10);
  expect(said(boardOf(fourteen, 'jon').around)).toEqual(['11 Jon 25', '12 Kai 20']);
  // Twelfth: Jon above her, then her, then Nora.
  expect(boardOf(fourteen, 'kai').top).toHaveLength(10);
  expect(said(boardOf(fourteen, 'kai').around)).toEqual(['11 Jon 25', '12 Kai 20', '13 Nora 15']);
  // Last: the one above and nobody below.
  expect(said(boardOf(fourteen, 'liv').around)).toEqual(['13 Nora 15', '14 Liv 10']);
  // Tenth, the last of the ten: the one below her follows, in a list of its own.
  expect(boardOf(fourteen, 'ina').top).toHaveLength(10);
  expect(said(boardOf(fourteen, 'ina').around)).toEqual(['11 Jon 25']);
  // First, or among the first nine: the ten and nothing more.
  expect(boardOf(fourteen, 'ada').top).toHaveLength(10);
  expect(boardOf(fourteen, 'ada').around).toEqual([]);
  expect(boardOf(fourteen, 'hal').around).toEqual([]);
});

it('gives equal XP one shared place, and the next XP the place after all who share it', () => {
  const board = boardOf(
    [scored('Nora', 30), scored('Carl', 30), scored('Ada', 20), scored('Bo', 30)],
    'nora',
  );

  // Within a shared place, by name.
  expect(said(board.top)).toEqual(['1 Bo 30', '1 Carl 30', '1 Nora 30', '4 Ada 20']);
  expect(board).toMatchObject({ place: 1, shared: true });
  // A tie across the tenth place keeps everyone who shares it among the top.
  const tied = [...fourteen.slice(0, 9), scored('Ina', 30), scored('Jon', 30), scored('Kai', 30)];
  expect(said(boardOf(tied, 'ada').top).slice(9)).toEqual(['10 Ina 30', '10 Jon 30', '10 Kai 30']);
});

it('gives no place for a week at nought or under it, and lists nobody without XP', () => {
  const board = boardOf([scored('Carl', 30), scored('Nora', -10), scored('Ada', 0)], 'nora');

  expect(said(board.top)).toEqual(['1 Carl 30']);
  expect(board).toMatchObject({ place: null, shared: false, around: [] });
  expect(boardOf([], 'nora')).toEqual({ place: null, shared: false, top: [], around: [] });
});

it('lists a member on Rank by the chapter’s setting and their own choice, and never where Rank is off', () => {
  // Everyone, with an opt-out: listed until they leave.
  expect(listedOnRank('opt-out', null)).toBe(true);
  expect(listedOnRank('opt-out', true)).toBe(true);
  expect(listedOnRank('opt-out', false)).toBe(false);
  // Only members who opt in: listed once they join.
  expect(listedOnRank('opt-in', null)).toBe(false);
  expect(listedOnRank('opt-in', true)).toBe(true);
  expect(listedOnRank('opt-in', false)).toBe(false);
  // Off: nobody, whatever they chose.
  for (const choice of [null, true, false]) expect(listedOnRank('off', choice)).toBe(false);
});

it('takes a season of one line’s name, with its days in order and a year at most (story 8.4)', () => {
  const spring = {
    id: '00000000-0000-4000-8000-000000000001',
    name: '  Spring   push ',
    first: '2027-03-01',
    last: '2027-03-01',
  };
  const reads = (more: object) => newSeasonSchema.safeParse({ ...spring, ...more });
  // One day is a season; its name is read as one line, without its outer spaces.
  expect(reads({}).data?.name).toBe('Spring push');
  expect(reads({ last: '2028-02-29' }).success).toBe(true);
  // Where each refusal is said: the name's field, or the last day's.
  const at = (more: object) =>
    reads(more).error?.issues.map(({ path, message }) => `${path.join('.')} ${message}`);
  expect(at({ last: '2028-03-01' })).toEqual(['last long']);
  expect(at({ last: '2027-02-28' })).toEqual(['last order']);
  expect(at({ name: ' ' })?.[0]).toMatch(/^name /);
  expect(at({ name: 'A'.repeat(41) })?.[0]).toMatch(/^name /);
  expect(at({ first: '2027-02-30' })?.[0]).toMatch(/^first /);
  expect(reads({ more: 'words' }).success).toBe(false);
});

it('says an empty or unreadable day under its own field, without asking the days’ order of it (review 1)', () => {
  const spring = {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Spring push',
    first: '2027-03-01',
    last: '2027-03-31',
  };
  const at = (more: object) =>
    newSeasonSchema
      .safeParse({ ...spring, ...more })
      .error?.issues.map(({ path }) => path.join('.'));
  expect(at({ first: '' })).toEqual(['first']);
  expect(at({ first: 'soon' })).toEqual(['first']);
  expect(at({ last: '' })).toEqual(['last']);
  expect(at({ first: '', last: '' })).toEqual(['first', 'last']);
  // The day after a season's last is where it ends, so that day must be one the calendar has.
  expect(at({ first: '9999-12-01', last: '9999-12-30' })).toBeUndefined();
  expect(at({ first: '9999-12-01', last: '9999-12-31' })).toEqual(['last']);
});
