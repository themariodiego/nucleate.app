import { expect, it } from 'vitest';
import { actions, can, roles, whoMay } from './permissions';

it('decides every action for every role, as the table says', () => {
  const table = Object.fromEntries(
    actions.map((action) => [action, roles.map((role) => can({ role }, action))]),
  );
  // In the order of the roles: a lead, a coordinator, a member.
  expect(table).toEqual({ invite: [true, false, false] });
});

it('names who may do each action, as `can` decides it', () => {
  for (const action of actions) {
    expect(whoMay(action)).toEqual(roles.filter((role) => can({ role }, action)));
  }
  expect(whoMay('invite')).toEqual(['lead']);
});
