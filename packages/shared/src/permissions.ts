/** The roles a person can hold in a chapter. */
export const roles = ['lead', 'coordinator', 'member'] as const;
export type Role = (typeof roles)[number];

/**
 * A team, as far as who may decide for it: the member who coordinates it, by their id in the
 * chapter, or nobody. A team coordinator is a member named on one team, whatever their role in the
 * chapter; the chapter's role "coordinator" gives nothing on a team.
 */
export interface TeamSubject {
  coordinator: string | null;
}

/**
 * Who may do what, as a table: for each thing that can be asked, the roles that may, and whether
 * the team coordinator of the team it is asked for may too. `invite` is everything about a
 * chapter's invitations: sending one, seeing who is invited, sending one again and cancelling one.
 * `manage-members` is changing a member's role, pausing or resuming their membership, and
 * removing them (story 2.5). `manage-teams` is creating a team, adding members to it or removing them, and naming its team
 * coordinator. `answer-join-requests` is accepting or declining a member who asked to join a team.
 * `change-settings` is reading the chapter's settings with their history, and changing them
 * (story 2.8). `publish-tasks` is writing a task as a draft, publishing one, and deciding on a
 * member's suggestion (story 3.1); suggesting one is every member's, and asks nothing here.
 * `assign-tasks` is giving an open task to a member to hold (story 3.3); claiming one and giving
 * it back are every member's, and ask nothing here either.
 */
const allowed = {
  invite: { roles: ['lead'] },
  'manage-members': { roles: ['lead'] },
  'manage-teams': { roles: ['lead'] },
  'answer-join-requests': { roles: ['lead'], teamCoordinator: true },
  'change-settings': { roles: ['lead'] },
  'publish-tasks': { roles: ['lead', 'coordinator'] },
  'assign-tasks': { roles: ['lead', 'coordinator'] },
} as const satisfies Record<string, { roles: readonly Role[]; teamCoordinator?: true }>;
export type Action = keyof typeof allowed;
export const actions = Object.keys(allowed) as Action[];

/** The actions that are asked for one team, which its team coordinator may take as well. */
export type TeamAction = {
  [A in Action]: (typeof allowed)[A] extends { teamCoordinator: true } ? A : never;
}[Action];

/**
 * Whether a member of a chapter may do something there. The one place that decides it: a chapter's
 * store asks here before it does anything, and a screen only to leave out what would be refused.
 * An action asked for one team is asked with the team, and the member's id in the chapter.
 */
export function can(actor: { role: Role }, action: Exclude<Action, TeamAction>): boolean;
export function can(
  actor: { id: string; role: Role },
  action: TeamAction,
  team: TeamSubject,
): boolean;
export function can(actor: { id?: string; role: Role }, action: Action, team?: TeamSubject) {
  if (whoMay(action).includes(actor.role)) return true;
  const forTheTeam = 'teamCoordinator' in allowed[action];
  return Boolean(forTheTeam && team?.coordinator && team.coordinator === actor.id);
}

/** The roles that may do something, in the order of `roles`: what a page that is not for everybody says it is for. */
export const whoMay = (action: Action): readonly Role[] =>
  roles.filter((role) => (allowed[action].roles as readonly Role[]).includes(role));
