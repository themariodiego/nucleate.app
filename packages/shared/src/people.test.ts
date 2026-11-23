import { expect, it } from 'vitest';
import { isFoundBy, memberChangeSchema, searchKey } from './people';

it('compares words without capitals, accents or extra spaces', () => {
  expect(['  SØREN ', 'Søren', 'soren'].map(searchKey)).toEqual(['soren', 'soren', 'soren']);
  expect(['Åse', 'Æble', 'José  María', 'Straße', 'Łukasz'].map(searchKey)).toEqual([
    'ase',
    'aeble',
    'jose maria',
    'strasse',
    'lukasz',
  ]);
});

it('finds a person by their name or by a skill, every word typed', () => {
  const mira = { name: 'Mira Exampleson', skills: ['Fundraising', 'Event planning'] };
  for (const typed of ['', '  ', 'mira', 'EXAMPLE', 'fund', 'event plan', 'mira even']) {
    expect(isFoundBy(typed, mira), typed).toBe(true);
  }
  for (const typed of ['søren', 'mira design', 'raisingfund']) {
    expect(isFoundBy(typed, mira), typed).toBe(false);
  }
});

it('takes one change at a time: a role, or where a membership stands', () => {
  for (const change of [{ role: 'lead' }, { status: 'paused' }, { status: 'removed' }]) {
    expect(memberChangeSchema.safeParse(change).success).toBe(true);
  }
  for (const change of [
    {},
    { role: 'owner' },
    { status: 'gone' },
    { role: 'lead', status: 'active' },
  ]) {
    expect(memberChangeSchema.safeParse(change).success, JSON.stringify(change)).toBe(false);
  }
});
