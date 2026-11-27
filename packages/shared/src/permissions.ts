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
 * A task in review, as far as who may review it (story 3.5): who holds it, whose work it is, and
 * who is named to review it by the rule of answer A7 (`reviewerOf`), or nobody.
 */
export interface ReviewSubject {
  holder: string;
  reviewer: string | null;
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
 * it back are every member's, and ask nothing here either. `review-tasks` is approving work that
 * was handed in, or sending it back with a comment (story 3.5): for the task's named reviewer,
 * whatever their role (`reviewer`), and for a lead; never for whoever did the work, whatever
 * their role, which is asked before anything else.
 */
const allowed = {
  invite: { roles: ['lead'] },
  'manage-members': { roles: ['lead'] },
  'manage-teams': { roles: ['lead'] },
  'answer-join-requests': { roles: ['lead'], teamCoordinator: true },
  'change-settings': { roles: ['lead'] },
  'publish-tasks': { roles: ['lead', 'coordinator'] },
  'assign-tasks': { roles: ['lead', 'coordinator'] },
  'review-tasks': { roles: ['lead'], reviewer: true },
} as const satisfies Record<
  string,
  { roles: readonly Role[]; teamCoordinator?: true; reviewer?: true }
>;
export type Action = keyof typeof allowed;
export const actions = Object.keys(allowed) as Action[];

/** The actions that are asked for one team, which its team coordinator may take as well. */
export type TeamAction = {
  [A in Action]: (typeof allowed)[A] extends { teamCoordinator: true } ? A : never;
}[Action];

/** The actions that are asked for one task in review, which its named reviewer may take as well. */
export type ReviewAction = {
  [A in Action]: (typeof allowed)[A] extends { reviewer: true } ? A : never;
}[Action];

/** The actions that are asked of nothing but the member's role. */
export type RoleAction = Exclude<Action, TeamAction | ReviewAction>;

/**
 * Whether a member of a chapter may do something there. The one place that decides it: a chapter's
 * store asks here before it does anything, and a screen only to leave out what would be refused.
 * An action asked for one team is asked with the team, and the member's id in the chapter; one
 * asked for a task in review with the task, the same way.
 */
export function can(actor: { role: Role }, action: RoleAction): boolean;
export function can(
  actor: { id: string; role: Role },
  action: TeamAction,
  team: TeamSubject,
): boolean;
export function can(
  actor: { id: string; role: Role },
  action: ReviewAction,
  task: ReviewSubject,
): boolean;
export function can(
  actor: { id?: string; role: Role },
  action: Action,
  subject?: TeamSubject | ReviewSubject,
) {
  // Nobody reviews their own work, whatever their role: asked before the role is.
  if (subject && 'holder' in subject && subject.holder === actor.id) return false;
  if (whoMay(action).includes(actor.role)) return true;
  if (subject && 'coordinator' in subject && 'teamCoordinator' in allowed[action]) {
    return Boolean(subject.coordinator && subject.coordinator === actor.id);
  }
  if (subject && 'reviewer' in subject && 'reviewer' in allowed[action]) {
    return Boolean(subject.reviewer && subject.reviewer === actor.id);
  }
  return false;
}

/** The roles that may do something, in the order of `roles`: what a page that is not for everybody says it is for. */
export const whoMay = (action: Action): readonly Role[] =>
  roles.filter((role) => (allowed[action].roles as readonly Role[]).includes(role));
