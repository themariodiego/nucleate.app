import { expect, it } from 'vitest';
import { actions, can, roles, whoMay } from './permissions';

it('decides every action for every role, as the table says', () => {
  const nobodyCoordinates = { coordinator: null };
  const table = Object.fromEntries(
    actions.map((action) => [
      action,
      roles.map((role) =>
        action === 'answer-join-requests'
          ? can({ id: 'm1', role }, action, nobodyCoordinates)
          : can({ role }, action),
      ),
    ]),
  );
  // In the order of the roles: a lead, a coordinator, a member.
  expect(table).toEqual({
    invite: [true, false, false],
    'manage-members': [true, false, false],
    'manage-teams': [true, false, false],
    'answer-join-requests': [true, false, false],
    'change-settings': [true, false, false],
    'publish-tasks': [true, true, false],
    'assign-tasks': [true, true, false],
  });
});

it('lets a team’s own team coordinator answer its requests, whatever their role, and nobody else', () => {
  const coordinatedByM1 = { coordinator: 'm1' };
  for (const role of roles) {
    expect(can({ id: 'm1', role }, 'answer-join-requests', coordinatedByM1), role).toBe(true);
  }
  // A member who coordinates another team, and the chapter's coordinator, are nobody on this one.
  expect(can({ id: 'm2', role: 'member' }, 'answer-join-requests', coordinatedByM1)).toBe(false);
  expect(can({ id: 'm2', role: 'coordinator' }, 'answer-join-requests', coordinatedByM1)).toBe(
    false,
  );
  // An empty id is nobody's, also on a team whose coordinator was never named.
  expect(can({ id: '', role: 'member' }, 'answer-join-requests', { coordinator: '' })).toBe(false);
});

it('names who may do each action by role, as `can` decides it for a team nobody coordinates', () => {
  for (const action of actions) {
    const may = (role: (typeof roles)[number]) =>
      action === 'answer-join-requests'
        ? can({ id: 'm1', role }, action, { coordinator: null })
        : can({ role }, action);
    expect(whoMay(action)).toEqual(roles.filter(may));
  }
  expect(whoMay('invite')).toEqual(['lead']);
  expect(whoMay('publish-tasks')).toEqual(['lead', 'coordinator']);
});
