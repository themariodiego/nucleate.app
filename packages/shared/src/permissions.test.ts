import { expect, it } from 'vitest';
import { actions, can, roles, whoMay } from './permissions';

// An action asked of a role alone, or, for those that take a subject, of a team nobody
// coordinates, of somebody else's task that names no reviewer, of somebody else's comment, event
// or XP: what the role alone decides.
const byRoleAlone = (role: (typeof roles)[number], action: (typeof actions)[number]) =>
  action === 'check-in' ||
  action === 'see-event-attendees' ||
  action === 'edit-event-drafts' ||
  action === 'manage-event-crew'
    ? can({ id: 'm1', role }, action, { owner: 'm2' })
    : action === 'answer-join-requests'
      ? can({ id: 'm1', role }, action, { coordinator: null })
      : action === 'review-tasks'
        ? can({ id: 'm1', role }, action, { holder: 'm2', reviewer: null })
        : action === 'edit-comments' ||
            action === 'delete-comments' ||
            action === 'manage-file-links'
          ? can({ id: 'm1', role }, action, { author: 'm2' })
          : action === 'correct-xp' || action === 'confirm-perks'
            ? can({ id: 'm1', role }, action, { member: 'm2' })
            : action === 'view-record'
              ? can({ id: 'm1', role }, action, { recordOwner: 'm2', sharedWithAsker: false })
              : action === 'open-one-on-one'
                ? can({ id: 'm1', role }, action, { participants: ['m2', 'm3'] })
                : action === 'see-partners' || action === 'manage-partners'
                  ? can({ id: 'm1', role }, action, { onPartnershipsTeam: false })
                  : can({ role }, action);

it('decides every action for every role, as the table says', () => {
  const table = Object.fromEntries(
    actions.map((action) => [action, roles.map((role) => byRoleAlone(role, action))]),
  );
  // In the order of the roles: a lead, a coordinator, a member.
  expect(table).toEqual({
    invite: [true, false, false],
    'check-in': [false, false, false],
    'manage-event-crew': [false, false, false],
    'manage-members': [true, false, false],
    'correct-xp': [true, false, false],
    'manage-teams': [true, false, false],
    'answer-join-requests': [true, false, false],
    'manage-onboarding': [true, false, false],
    'change-settings': [true, false, false],
    'publish-tasks': [true, true, false],
    'publish-playbooks': [true, true, false],
    'assign-tasks': [true, true, false],
    'review-tasks': [true, false, false],
    'edit-comments': [false, false, false],
    'review-proposals': [true, false, false],
    'edit-event-drafts': [true, false, false],
    'see-event-attendees': [false, false, false],
    'delete-comments': [true, false, false],
    'run-seasons': [true, false, false],
    'offer-perks': [true, false, false],
    'confirm-perks': [true, false, false],
    'view-record': [false, false, false],
    'see-shared-goals': [true, false, false],
    'open-one-on-one': [false, false, false],
    'post-opportunities': [true, true, true],
    'send-feedback': [true, true, true],
    'handle-feedback': [true, false, false],
    'see-chapter-health': [true, false, false],
    'see-partners': [true, false, false],
    'manage-partners': [true, false, false],
    'manage-slack': [true, false, false],
    'attach-file-links': [true, true, true],
    'manage-file-links': [true, true, false],
    'import-data': [true, false, false],
    'export-chapter': [true, false, false],
    'send-release-notes': [true, false, false],
  });
});

it('lets only leads send release notes emails (story 12.3)', () => {
  expect(can({ role: 'lead' }, 'send-release-notes')).toBe(true);
  expect(can({ role: 'coordinator' }, 'send-release-notes')).toBe(false);
  expect(can({ role: 'member' }, 'send-release-notes')).toBe(false);
  expect(whoMay('send-release-notes')).toEqual(['lead']);
});

it('lets only leads manage Slack updates (story 11.4)', () => {
  expect(can({ role: 'lead' }, 'manage-slack')).toBe(true);
  expect(can({ role: 'coordinator' }, 'manage-slack')).toBe(false);
  expect(can({ role: 'member' }, 'manage-slack')).toBe(false);
  expect(whoMay('manage-slack')).toEqual(['lead']);
});

it('lets only leads import members and past events (story 11.5)', () => {
  expect(can({ role: 'lead' }, 'import-data')).toBe(true);
  expect(can({ role: 'coordinator' }, 'import-data')).toBe(false);
  expect(can({ role: 'member' }, 'import-data')).toBe(false);
  expect(whoMay('import-data')).toEqual(['lead']);
});

it('lets only leads see chapter health (story 10.3)', () => {
  expect(can({ role: 'lead' }, 'see-chapter-health')).toBe(true);
  expect(can({ role: 'coordinator' }, 'see-chapter-health')).toBe(false);
  expect(can({ role: 'member' }, 'see-chapter-health')).toBe(false);
  expect(whoMay('see-chapter-health')).toEqual(['lead']);
});

it('lets a lead correct another member’s XP, never their own, and nobody else any (story 8.1)', () => {
  const norasXp = { member: 'nora' };
  expect(can({ id: 'greta', role: 'lead' }, 'correct-xp', norasXp)).toBe(true);
  // A lead's own XP is another lead's to correct: asked before the role is.
  expect(can({ id: 'nora', role: 'lead' }, 'correct-xp', norasXp)).toBe(false);
  for (const role of ['coordinator', 'member'] as const) {
    expect(can({ id: 'greta', role }, 'correct-xp', norasXp), role).toBe(false);
    expect(can({ id: 'nora', role }, 'correct-xp', norasXp), role).toBe(false);
  }
  expect(whoMay('correct-xp')).toEqual(['lead']);
});

it('lets a lead confirm another member’s request for a perk, never their own, and nobody else any (story 8.5)', () => {
  const norasRequest = { member: 'nora' };
  expect(can({ id: 'greta', role: 'lead' }, 'confirm-perks', norasRequest)).toBe(true);
  expect(can({ id: 'nora', role: 'lead' }, 'confirm-perks', norasRequest)).toBe(false);
  for (const role of ['coordinator', 'member'] as const) {
    expect(can({ id: 'greta', role }, 'confirm-perks', norasRequest), role).toBe(false);
    expect(can({ role }, 'offer-perks'), role).toBe(false);
  }
  expect(whoMay('offer-perks')).toEqual(['lead']);
});

it('lets any active role in the chapter post opportunities (story 9.4)', () => {
  for (const role of roles) {
    expect(can({ role }, 'post-opportunities'), role).toBe(true);
  }
  expect(whoMay('post-opportunities')).toEqual(['lead', 'coordinator', 'member']);
});

it('lets any active role in the chapter send feedback (story 10.1)', () => {
  for (const role of roles) {
    expect(can({ role }, 'send-feedback'), role).toBe(true);
  }
  expect(whoMay('send-feedback')).toEqual(['lead', 'coordinator', 'member']);
});

it('lets leads alone handle feedback in the chapter inbox (story 10.2)', () => {
  expect(can({ role: 'lead' }, 'handle-feedback')).toBe(true);
  expect(can({ role: 'coordinator' }, 'handle-feedback')).toBe(false);
  expect(can({ role: 'member' }, 'handle-feedback')).toBe(false);
  expect(whoMay('handle-feedback')).toEqual(['lead']);
});

it('lets a comment’s author alone edit it, whatever their role, and no lead another’s (story 3.6)', () => {
  const norasComment = { author: 'nora' };
  for (const role of roles) {
    expect(can({ id: 'nora', role }, 'edit-comments', norasComment), role).toBe(true);
    expect(can({ id: 'greta', role }, 'edit-comments', norasComment), role).toBe(false);
  }
  // An empty id is nobody's, also on a comment whose author is unknown.
  expect(can({ id: '', role: 'lead' }, 'edit-comments', { author: '' })).toBe(false);
  expect(whoMay('edit-comments')).toEqual([]);
});

it('lets a comment’s author delete it, whatever their role, and a lead another’s, never a coordinator or a member (answer A40)', () => {
  const norasComment = { author: 'nora' };
  for (const role of roles) {
    expect(can({ id: 'nora', role }, 'delete-comments', norasComment), role).toBe(true);
  }
  expect(can({ id: 'greta', role: 'lead' }, 'delete-comments', norasComment)).toBe(true);
  expect(can({ id: 'greta', role: 'coordinator' }, 'delete-comments', norasComment)).toBe(false);
  expect(can({ id: 'greta', role: 'member' }, 'delete-comments', norasComment)).toBe(false);
  expect(can({ id: '', role: 'member' }, 'delete-comments', { author: '' })).toBe(false);
  expect(whoMay('delete-comments')).toEqual(['lead']);
});

it('lets a task’s named reviewer review it, whatever their role, a lead too, and never whoever did the work (story 3.5)', () => {
  const norasWork = { holder: 'nora', reviewer: 'carl' };
  for (const role of roles) {
    expect(can({ id: 'carl', role }, 'review-tasks', norasWork), role).toBe(true);
  }
  // A lead who is not the named reviewer may; a coordinator or a member who is not may not.
  expect(can({ id: 'greta', role: 'lead' }, 'review-tasks', norasWork)).toBe(true);
  expect(can({ id: 'greta', role: 'coordinator' }, 'review-tasks', norasWork)).toBe(false);
  expect(can({ id: 'greta', role: 'member' }, 'review-tasks', norasWork)).toBe(false);
  // The holder never reviews their own work: not as the named reviewer, not as a lead.
  for (const role of roles) {
    expect(can({ id: 'nora', role }, 'review-tasks', norasWork), role).toBe(false);
    expect(can({ id: 'nora', role }, 'review-tasks', { holder: 'nora', reviewer: 'nora' })).toBe(
      false,
    );
  }
  // Nobody is named: a lead may, nobody else; an empty id is nobody's.
  expect(
    can({ id: 'greta', role: 'lead' }, 'review-tasks', { holder: 'nora', reviewer: null }),
  ).toBe(true);
  expect(
    can({ id: 'carl', role: 'member' }, 'review-tasks', { holder: 'nora', reviewer: null }),
  ).toBe(false);
  expect(can({ id: '', role: 'member' }, 'review-tasks', { holder: 'nora', reviewer: '' })).toBe(
    false,
  );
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

it('names who may do each action by role, as `can` decides it for a team nobody coordinates and a task that names no reviewer', () => {
  for (const action of actions) {
    expect(whoMay(action)).toEqual(roles.filter((role) => byRoleAlone(role, action)));
  }
  expect(whoMay('invite')).toEqual(['lead']);
  expect(whoMay('publish-tasks')).toEqual(['lead', 'coordinator']);
});

it('gives crew management to the event owner for every chapter role', () => {
  for (const role of roles) {
    expect(can({ id: 'owner', role }, 'manage-event-crew', { owner: 'owner' })).toBe(true);
    expect(can({ id: 'other', role }, 'manage-event-crew', { owner: 'owner' })).toBe(false);
  }
});

it('reserves the event roster for the owner, in every role', () => {
  for (const role of roles) {
    expect(can({ id: 'm1', role }, 'see-event-attendees', { owner: 'm1' })).toBe(true);
    expect(can({ id: 'm2', role }, 'see-event-attendees', { owner: 'm1' })).toBe(false);
  }
});

it('keeps a member’s growth record private to themselves unless shared with an active lead (story 9.1)', () => {
  for (const role of roles) {
    // Owner always sees their own record, shared or not.
    expect(
      can({ id: 'carl', role }, 'view-record', { recordOwner: 'carl', sharedWithAsker: false }),
    ).toBe(true);
    // Unshared record is refused to every other role, leads included.
    expect(
      can({ id: 'greta', role }, 'view-record', { recordOwner: 'carl', sharedWithAsker: false }),
    ).toBe(false);
  }
  // A lead whom the member shared with may read it.
  expect(
    can({ id: 'greta', role: 'lead' }, 'view-record', {
      recordOwner: 'carl',
      sharedWithAsker: true,
    }),
  ).toBe(true);
  // A non-lead (such as a demoted lead) cannot read it even if a share row existed.
  for (const role of ['coordinator', 'member'] as const) {
    expect(
      can({ id: 'greta', role }, 'view-record', { recordOwner: 'carl', sharedWithAsker: true }),
    ).toBe(false);
  }
  // Empty ids are refused.
  expect(
    can({ id: '', role: 'lead' }, 'view-record', { recordOwner: '', sharedWithAsker: true }),
  ).toBe(false);
  expect(whoMay('view-record')).toEqual([]);
});

it('lets leads alone see goals that members chose to share (story 9.2)', () => {
  expect(can({ role: 'lead' }, 'see-shared-goals')).toBe(true);
  expect(can({ role: 'coordinator' }, 'see-shared-goals')).toBe(false);
  expect(can({ role: 'member' }, 'see-shared-goals')).toBe(false);
  expect(whoMay('see-shared-goals')).toEqual(['lead']);
});

it('limits a 1:1 strictly to its two participants, refusing other leads and empty ids (story 9.3)', () => {
  const pair = { participants: ['greta', 'nora'] as const };
  for (const role of roles) {
    expect(can({ id: 'greta', role }, 'open-one-on-one', pair), `greta ${role}`).toBe(true);
    expect(can({ id: 'nora', role }, 'open-one-on-one', pair), `nora ${role}`).toBe(true);
    expect(can({ id: 'carl', role }, 'open-one-on-one', pair), `carl ${role}`).toBe(false);
  }
  expect(can({ id: '', role: 'lead' }, 'open-one-on-one', { participants: ['', 'nora'] })).toBe(
    false,
  );
  expect(whoMay('open-one-on-one')).toEqual([]);
});

it('limits partners to chapter leads and active members of the partnerships team (story 10.4)', () => {
  for (const action of ['see-partners', 'manage-partners'] as const) {
    expect(can({ role: 'lead' }, action, { onPartnershipsTeam: false }), `lead off ${action}`).toBe(
      true,
    );
    expect(can({ role: 'lead' }, action, { onPartnershipsTeam: true }), `lead on ${action}`).toBe(
      true,
    );
    expect(
      can({ role: 'coordinator' }, action, { onPartnershipsTeam: true }),
      `coordinator on ${action}`,
    ).toBe(true);
    expect(
      can({ role: 'coordinator' }, action, { onPartnershipsTeam: false }),
      `coordinator off ${action}`,
    ).toBe(false);
    expect(
      can({ role: 'member' }, action, { onPartnershipsTeam: true }),
      `member on ${action}`,
    ).toBe(true);
    expect(
      can({ role: 'member' }, action, { onPartnershipsTeam: false }),
      `member off ${action}`,
    ).toBe(false);
    expect(whoMay(action)).toEqual(['lead']);
  }
});

it('lets any active role attach file links, and lets leads, coordinators or the adder manage them (story 11.6)', () => {
  for (const role of roles) {
    expect(can({ role }, 'attach-file-links'), role).toBe(true);
    expect(can({ id: 'nora', role }, 'manage-file-links', { author: 'nora' }), role).toBe(true);
  }
  expect(can({ id: 'greta', role: 'lead' }, 'manage-file-links', { author: 'nora' })).toBe(true);
  expect(can({ id: 'carl', role: 'coordinator' }, 'manage-file-links', { author: 'nora' })).toBe(
    true,
  );
  expect(can({ id: 'other', role: 'member' }, 'manage-file-links', { author: 'nora' })).toBe(false);
  expect(can({ id: '', role: 'member' }, 'manage-file-links', { author: '' })).toBe(false);
  expect(whoMay('attach-file-links')).toEqual(['lead', 'coordinator', 'member']);
  expect(whoMay('manage-file-links')).toEqual(['lead', 'coordinator']);
});

it('lets leads alone export chapter content (story 12.4)', () => {
  expect(can({ role: 'lead' }, 'export-chapter')).toBe(true);
  expect(can({ role: 'coordinator' }, 'export-chapter')).toBe(false);
  expect(can({ role: 'member' }, 'export-chapter')).toBe(false);
  expect(whoMay('export-chapter')).toEqual(['lead']);
});
