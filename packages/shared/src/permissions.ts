/** The roles a person can hold in a chapter. */
export const roles = ['lead', 'coordinator', 'member'] as const;
export type Role = (typeof roles)[number];

/**
 * Who may do what, as a table: for each thing that can be asked, the roles that may. `invite` is
 * everything about a chapter's invitations: sending one, seeing who is invited, sending one again
 * and cancelling one. `manage-members` is changing a member's role, pausing or resuming their
 * membership, and removing them.
 */
const allowed = {
  invite: ['lead'],
  'manage-members': ['lead'],
} as const satisfies Record<string, readonly Role[]>;
export type Action = keyof typeof allowed;
export const actions = Object.keys(allowed) as Action[];

/**
 * Whether a member of a chapter may do something there. The one place that decides it: a chapter's
 * store asks here before it does anything, and a screen only to leave out what would be refused.
 */
export const can = (actor: { role: Role }, action: Action): boolean =>
  (allowed[action] as readonly Role[]).includes(actor.role);
