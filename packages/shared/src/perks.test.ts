import { expect, it } from 'vitest';
import { newPerkSchema, qualifiesFor } from './perks';

it('qualifies a member by the very role a perk names, whatever their XP', () => {
  const rule = { by: 'role', role: 'coordinator' } as const;
  expect(qualifiesFor(rule, 'coordinator', null)).toBe(true);
  expect(qualifiesFor(rule, 'lead', 900)).toBe(false);
  expect(qualifiesFor(rule, 'member', 900)).toBe(false);
});

it('qualifies a member by XP in the season that runs, from the very figure, and nobody without one', () => {
  const rule = { by: 'xp', xp: 50 } as const;
  expect(qualifiesFor(rule, 'member', 50)).toBe(true);
  expect(qualifiesFor(rule, 'member', 49)).toBe(false);
  expect(qualifiesFor(rule, 'lead', null)).toBe(false);
  expect(qualifiesFor(rule, 'member', -10)).toBe(false);
});

it('takes a perk of one line each, and XP as a whole number from 1 to 10000', () => {
  const perk = {
    id: crypto.randomUUID(),
    name: '  Lab   tour ',
    what: 'A guided tour.',
    rule: { by: 'xp', xp: 50 },
  };
  expect(newPerkSchema.parse(perk).name).toBe('Lab tour');
  for (const xp of [0, 10_001, 2.5, '50', null])
    expect(newPerkSchema.safeParse({ ...perk, rule: { by: 'xp', xp } }).success, String(xp)).toBe(
      false,
    );
  expect(newPerkSchema.safeParse({ ...perk, name: ' ' }).success).toBe(false);
  expect(newPerkSchema.safeParse({ ...perk, what: 'x'.repeat(201) }).success).toBe(false);
  expect(newPerkSchema.safeParse({ ...perk, rule: { by: 'role', role: 'chair' } }).success).toBe(
    false,
  );
  expect(newPerkSchema.safeParse({ ...perk, extra: true }).success).toBe(false);
});
