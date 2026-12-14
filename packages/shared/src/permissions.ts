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

/** A comment, as far as who may edit or delete it (story 3.6): the member who wrote it, by their id in the chapter. */
export interface CommentSubject {
  author: string;
}

/** A member's XP, as far as who may correct it (story 8.1): whose it is, by their id in the chapter. */
export interface XpSubject {
  member: string;
}

/** A 1:1, as far as who may open or edit it (story 9.3): its two participants alone, by their ids in the chapter. */
export interface OneOnOneSubject {
  participants: readonly [string, string];
}

/**
 * A member's growth record, as far as who may read it (story 9.1): whose it is, and whether that
 * member has shared it with the asker.
 */
export interface RecordSubject {
  recordOwner: string;
  sharedWithAsker: boolean;
}

/**
 * A chapter's partners pipeline (story 10.4): for chapter leads and active members of the
 * chapter's partnerships team alone.
 */
export interface PartnersSubject {
  onPartnershipsTeam: boolean;
}

/**
 * Who may do what, as a table: for each thing that can be asked, the roles that may, and whether
 * the team coordinator of the team it is asked for may too. `invite` is everything about a
 * chapter's invitations: sending one, seeing who is invited, sending one again and cancelling one.
 * `manage-members` is changing a member's role, pausing or resuming their membership, and
 * removing them (story 2.5). `correct-xp` is adding XP to a member's ledger or taking some away,
 * with a reason the member reads (story 8.1): asked with whose XP it is (`member`), since nobody
 * corrects their own, whatever their role, which is asked before anything else. `manage-teams` is creating a team, adding
 * members to it or removing them, and naming its team coordinator. `answer-join-requests` is accepting or declining a member who asked to join a team.
 * `change-settings` is reading the chapter's settings with their history, and changing them
 * (story 2.8). `publish-tasks` is writing a task as a draft, publishing one, and deciding on a
 * member's suggestion (story 3.1), and (story 3.8) keeping a task's words as a template and
 * deleting a template, since whoever may put a task on the board may keep its words for the next;
 * suggesting one is every member's, and asks nothing here.
 * `assign-tasks` is giving an open task to a member to hold (story 3.3); claiming one and giving
 * it back are every member's, and ask nothing here either. `review-tasks` is approving work that
 * was handed in, or sending it back with a comment (story 3.5): for the task's named reviewer,
 * whatever their role (`reviewer`), and for a lead; never for whoever did the work, whatever
 * their role, which is asked before anything else. `edit-comments` is changing a comment on a
 * task (story 3.6): for its author alone (`author`), whatever their role, and for no role as such,
 * a lead's included. `delete-comments` is deleting one: for its author, and for a lead (answer
 * A40), whose deletion of another's is listed in the chapter's history. `run-seasons` is starting
 * a season of Rank with a name and dates, and ending one before its last day (story 8.4).
 * `offer-perks` is listing a perk with what it is and how to qualify (story 8.5), and
 * `confirm-perks` confirming a member's request for one: asked with whose request it is
 * (`member`), since nobody confirms their own, whatever their role.
 * `view-record` is reading a member's growth record (story 9.1): for the member themselves, or for
 * a lead of the chapter whom the member has shared their record with, and for nobody else.
 * `see-chapter-health` is reading and exporting the chapter's aggregate health numbers (story
 * 10.3): for leads alone.
 */
const allowed = {
  invite: { roles: ['lead'] },
  'manage-members': { roles: ['lead'] },
  'correct-xp': { roles: ['lead'], member: true },
  'manage-teams': { roles: ['lead'] },
  'answer-join-requests': { roles: ['lead'], teamCoordinator: true },
  'manage-onboarding': { roles: ['lead'] },
  'change-settings': { roles: ['lead'] },
  'publish-playbooks': { roles: ['lead', 'coordinator'] },
  'publish-tasks': { roles: ['lead', 'coordinator'] },
  'assign-tasks': { roles: ['lead', 'coordinator'] },
  'review-tasks': { roles: ['lead'], reviewer: true },
  'check-in': { roles: [], eventOwner: true, eventCrew: true },
  'manage-event-crew': { roles: [], eventOwner: true },
  'edit-comments': { roles: [], author: true },
  'review-proposals': { roles: ['lead'] },
  'edit-event-drafts': { roles: ['lead'], eventOwner: true },
  'see-event-attendees': { roles: [], eventOwner: true },
  'delete-comments': { roles: ['lead'], author: true },
  'run-seasons': { roles: ['lead'] },
  'offer-perks': { roles: ['lead'] },
  'confirm-perks': { roles: ['lead'], member: true },
  'view-record': { roles: [], recordOwner: true },
  'see-shared-goals': { roles: ['lead'] },
  'open-one-on-one': { roles: [], participants: true },
  'post-opportunities': { roles: ['lead', 'coordinator', 'member'] },
  'send-feedback': { roles: ['lead', 'coordinator', 'member'] },
  'handle-feedback': { roles: ['lead'] },
  'see-chapter-health': { roles: ['lead'] },
  'see-partners': { roles: ['lead'], partnershipsTeam: true },
  'manage-partners': { roles: ['lead'], partnershipsTeam: true },
  'manage-slack': { roles: ['lead'] },
  'attach-file-links': { roles: ['lead', 'coordinator', 'member'] },
  'manage-file-links': { roles: ['lead', 'coordinator'], author: true },
  'import-data': { roles: ['lead'] },
  'export-chapter': { roles: ['lead'] },
  'send-release-notes': { roles: ['lead'] },
} as const satisfies Record<
  string,
  {
    roles: readonly Role[];
    teamCoordinator?: true;
    reviewer?: true;
    author?: true;
    eventOwner?: true;
    eventCrew?: true;
    member?: true;
    recordOwner?: true;
    participants?: true;
    partnershipsTeam?: true;
  }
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

/** The actions that are asked for one comment, which its author may take whatever their role. */
export type AuthorAction = {
  [A in Action]: (typeof allowed)[A] extends { author: true } ? A : never;
}[Action];

type EventOwnerAction = {
  [A in Action]: (typeof allowed)[A] extends { eventOwner: true } ? A : never;
}[Action];
interface EventSubject {
  owner: string;
  holdsRole?: boolean;
}

/** The actions that are asked for one member's own things, which that member never takes on them. */
export type MemberAction = {
  [A in Action]: (typeof allowed)[A] extends { member: true } ? A : never;
}[Action];

/** The actions that are asked for a member's private growth record (story 9.1). */
export type RecordAction = {
  [A in Action]: (typeof allowed)[A] extends { recordOwner: true } ? A : never;
}[Action];

/** The actions that are asked of a 1:1, which only its two participants may take (never other leads). */
export type OneOnOneAction = {
  [A in Action]: (typeof allowed)[A] extends { participants: true } ? A : never;
}[Action];

/** The actions that are asked of Partners, for leads and active members of the Partnerships team. */
export type PartnersAction = {
  [A in Action]: (typeof allowed)[A] extends { partnershipsTeam: true } ? A : never;
}[Action];

/** The actions that are asked of nothing but the member's role. */
export type RoleAction = Exclude<
  Action,
  | TeamAction
  | ReviewAction
  | AuthorAction
  | EventOwnerAction
  | MemberAction
  | RecordAction
  | OneOnOneAction
  | PartnersAction
>;

/**
 * Whether a member of a chapter may do something there. The one place that decides it: a chapter's
 * store asks here before it does anything, and a screen only to leave out what would be refused.
 * An action asked for one team is asked with the team, and the member's id in the chapter; one
 * asked for a task in review with the task, one asked for a comment with the comment, one asked of
 * a member's XP with whose it is, and one asked of a member's growth record with whose it is and
 * whether it is shared with the asker, the same way.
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
  actor: { id: string; role: Role },
  action: AuthorAction,
  comment: CommentSubject,
): boolean;
export function can(
  actor: { id: string; role: Role },
  action: EventOwnerAction,
  event: EventSubject,
): boolean;
export function can(
  actor: { id: string; role: Role },
  action: MemberAction,
  xp: XpSubject,
): boolean;
export function can(
  actor: { id: string; role: Role },
  action: RecordAction,
  record: RecordSubject,
): boolean;
export function can(
  actor: { id: string; role: Role },
  action: OneOnOneAction,
  oneOnOne: OneOnOneSubject,
): boolean;
export function can(
  actor: { id?: string; role: Role },
  action: PartnersAction,
  partners: PartnersSubject,
): boolean;
export function can(
  actor: { id?: string; role: Role },
  action: Action,
  subject?:
    | TeamSubject
    | ReviewSubject
    | CommentSubject
    | EventSubject
    | XpSubject
    | RecordSubject
    | OneOnOneSubject
    | PartnersSubject,
) {
  // Nobody reviews their own work, nor corrects their own XP, whatever their role: asked before
  // the role is.
  if (subject && 'holder' in subject && subject.holder === actor.id) return false;
  if (subject && 'member' in subject && (!actor.id || subject.member === actor.id)) return false;
  if (whoMay(action).includes(actor.role)) return true;
  if (subject && 'recordOwner' in subject && 'recordOwner' in allowed[action]) {
    if (actor.id && subject.recordOwner === actor.id) return true;
    return Boolean(actor.id && actor.role === 'lead' && subject.sharedWithAsker);
  }
  if (subject && 'coordinator' in subject && 'teamCoordinator' in allowed[action]) {
    return Boolean(subject.coordinator && subject.coordinator === actor.id);
  }
  if (subject && 'reviewer' in subject && 'reviewer' in allowed[action]) {
    return Boolean(subject.reviewer && subject.reviewer === actor.id);
  }
  if (subject && 'holdsRole' in subject && subject.holdsRole && 'eventCrew' in allowed[action])
    return true;
  if (subject && 'owner' in subject && 'eventOwner' in allowed[action])
    return Boolean(actor.id && subject.owner === actor.id);
  if (subject && 'author' in subject && 'author' in allowed[action]) {
    return Boolean(subject.author && subject.author === actor.id);
  }
  if (subject && 'participants' in subject && 'participants' in allowed[action]) {
    return Boolean(actor.id && subject.participants.includes(actor.id));
  }
  if (subject && 'onPartnershipsTeam' in subject && 'partnershipsTeam' in allowed[action]) {
    return subject.onPartnershipsTeam;
  }
  return false;
}

/** The roles that may do something, in the order of `roles`: what a page that is not for everybody says it is for. */
export const whoMay = (action: Action): readonly Role[] =>
  roles.filter((role) => (allowed[action].roles as readonly Role[]).includes(role));
