import { expect, it } from 'vitest';
import { addToTeamSchema, newTeamSchema, teamLimits, teamNameKey } from './teams';

it('keeps a team’s name and purpose as one plain line, and refuses spaces alone', () => {
  expect(newTeamSchema.parse({ name: '  Out \t reach ', purpose: 'Brings\n people in. ' })).toEqual(
    { name: 'Out reach', purpose: 'Brings people in.' },
  );
  for (const blank of ['', '   ', '\n\t']) {
    expect(newTeamSchema.safeParse({ name: blank, purpose: 'For things.' }).success).toBe(false);
    expect(newTeamSchema.safeParse({ name: 'Events', purpose: blank }).success).toBe(false);
  }
});

it('takes a name and a purpose of the longest allowed, and nothing a letter longer', () => {
  const [name, purpose] = [teamLimits.name, teamLimits.purpose].map((most) => 'a'.repeat(most));
  expect(newTeamSchema.safeParse({ name, purpose }).success).toBe(true);
  // Spaces around the longest do not count against it.
  expect(newTeamSchema.safeParse({ name: ` ${name} `, purpose }).success).toBe(true);
  expect(newTeamSchema.safeParse({ name: `${name}a`, purpose }).success).toBe(false);
  expect(newTeamSchema.safeParse({ name, purpose: `${purpose}a` }).success).toBe(false);
  expect(newTeamSchema.safeParse({ name: 5, purpose }).success).toBe(false);
});

it('compares two names whatever their capitals and spaces', () => {
  expect(teamNameKey('  OUT  reach ')).toBe(teamNameKey('Out reach'));
  // The same letters written in two ways of Unicode are one name.
  expect(teamNameKey('Café')).toBe(teamNameKey('Café'));
  expect(teamNameKey('Outreach')).not.toBe(teamNameKey('Out reach'));
});

it('adds at least one member and at most fifty, each once', () => {
  expect(addToTeamSchema.safeParse({ members: ['a', 'b'] }).success).toBe(true);
  expect(addToTeamSchema.safeParse({ members: [] }).success).toBe(false);
  expect(addToTeamSchema.safeParse({ members: ['a', 'a'] }).success).toBe(false);
  const many = Array.from({ length: 51 }, (_, at) => `m${at}`);
  expect(addToTeamSchema.safeParse({ members: many }).success).toBe(false);
  expect(addToTeamSchema.safeParse({ members: [''] }).success).toBe(false);
});
