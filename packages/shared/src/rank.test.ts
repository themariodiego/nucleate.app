import { expect, it } from 'vitest';
import { boardOf, type Score } from './rank';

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

it('shows no gap where the member’s neighbours follow the top ten, and nothing below the last', () => {
  // Eleventh: the one above is tenth, so the list goes on to the one below her.
  expect(said(boardOf(fourteen, 'jon').top).slice(9)).toEqual([
    '10 Ina 30',
    '11 Jon 25',
    '12 Kai 20',
  ]);
  expect(boardOf(fourteen, 'jon').around).toEqual([]);
  // Twelfth: Jon above her, then her, then Nora, straight on from the ten.
  expect(said(boardOf(fourteen, 'kai').top).slice(10)).toEqual([
    '11 Jon 25',
    '12 Kai 20',
    '13 Nora 15',
  ]);
  // Last: the one above and nobody below.
  expect(said(boardOf(fourteen, 'liv').around)).toEqual(['13 Nora 15', '14 Liv 10']);
  // Tenth, among the ten: the one below her follows.
  expect(said(boardOf(fourteen, 'ina').top).slice(9)).toEqual(['10 Ina 30', '11 Jon 25']);
  // First, or among the first nine: the ten and nothing more.
  expect(boardOf(fourteen, 'ada').top).toHaveLength(10);
  expect(boardOf(fourteen, 'ada').around).toEqual([]);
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
