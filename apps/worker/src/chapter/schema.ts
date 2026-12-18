import {
  accents,
  leaderboards,
  memberStatuses,
  proposalStatuses,
  currencyWithoutHome,
  mailKinds,
  type FocusLength,
  type GuideContent,
  type GuidePublication,
  type MailMessage,
  notificationKinds,
  roles,
  stepKinds,
  taskEventKinds,
  taskSizes,
  taskStates,
  weekDays,
  xpKinds,
  type Role,
  type SettingChanged,
} from '@nucleate/shared';
import { feedbackKinds, feedbackStatuses } from '@nucleate/shared/feedback';
import { fileLinkTargetKinds } from '@nucleate/shared/file-links';
import { opportunityKinds } from '@nucleate/shared/opportunities';
import { partnerStages, partnerSupportKinds } from '@nucleate/shared/partners';
import {
  slackPostKinds,
  slackPostStatuses,
  type SlackAuditAction,
  type SlackUpdateKind,
} from '@nucleate/shared/slack';
import { sql } from 'drizzle-orm';
import {
  customType,
  integer,
  primaryKey,
  index,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

const id = text().primaryKey();
const createdAt = integer({ mode: 'timestamp_ms' }).notNull();

const skills = () => text({ mode: 'json' }).$type<string[]>().notNull().default([]);

/**
 * A member and their profile in this chapter (story 2.4). A profile is a membership's, not a
 * person's: what somebody says of themselves in one chapter is that chapter's alone. `name` is
 * empty until the member has said it, on their first sign-in. `email` is the address they were
 * invited by, shown to the other members only when `showEmail` says so. `timeZone` is null until
 * they choose one. `showWorking` is whether the others see them among who is working now (story
 * 7.3), which they do until the member says otherwise. A member who is removed keeps their row,
 * their name and their id, marked `removed`, so that what they did stays under their name (story
 * 2.5); the rest of their profile goes with them.
 */
export const members = sqliteTable('members', {
  id,
  redemptionRef: text(),
  userId: text().notNull().unique(),
  name: text().notNull(),
  role: text({ enum: roles }).notNull(),
  status: text({ enum: memberStatuses }).notNull().default('active'),
  createdAt,
  email: text(),
  line: text().notNull().default(''),
  work: text().notNull().default(''),
  skills: skills(),
  wants: skills(),
  timeZone: text(),
  showEmail: integer({ mode: 'boolean' }).notNull().default(false),
  showWorking: integer({ mode: 'boolean' }).notNull().default(true),
  updatedAt: integer({ mode: 'timestamp_ms' }),
});

// The store's own SQLite keeps a BLOB as an ArrayBuffer, and hands one back.
const bytes = customType<{ data: ArrayBuffer; driverData: ArrayBuffer }>({
  dataType: () => 'blob',
});

/**
 * A member's photo, one at most, apart from the member so that reading members never reads
 * photos. Its `id` is new with every photo, and is how answers name it: a new photo, a new name.
 */
export const photos = sqliteTable('photos', {
  memberId: text()
    .primaryKey()
    .references(() => members.id, { onDelete: 'cascade' }),
  id: text().notNull().unique(),
  jpeg: bytes().notNull(),
  createdAt,
});

/**
 * Who has been invited and has not joined yet, with the role they are invited to: the role lives
 * in the chapter. What opens an invitation, and when it ends, is the directory's to keep.
 */
export const invitations = sqliteTable('invitations', {
  id,
  email: text().notNull().unique(),
  role: text({ enum: roles }).notNull(),
  createdAt,
});

// The welcome guide starts before anyone joins. Its owner is the chapter’s leads until assigned.
export const playbooks = sqliteTable('playbooks', {
  id,
  title: text().notNull(),
  body: text().notNull(),
  category: text().notNull().default('Getting started'),
  purpose: text().notNull().default('Find your first steps in the chapter.'),
  ownerId: text().references(() => members.id),
  version: integer().notNull().default(1),
  publication: text({ mode: 'json' }).$type<GuidePublication>(),
  reviewedAt: integer({ mode: 'timestamp_ms' }),
  createdAt,
});

// The current publication lives in playbooks. Publishing archives the displaced version first.
export const playbookVersions = sqliteTable(
  'playbook_versions',
  {
    guideId: text()
      .notNull()
      .references(() => playbooks.id, { onDelete: 'cascade' }),
    version: integer().notNull(),
    content: text({ mode: 'json' }).$type<GuideContent>().notNull(),
    publication: text({ mode: 'json' }).$type<GuidePublication>(),
  },
  (row) => [primaryKey({ columns: [row.guideId, row.version] })],
);

// A suggestion doubles as an inbox item for each owner. Opening it retains the words on the guide.
export const playbookSuggestions = sqliteTable(
  'playbook_suggestions',
  {
    id: text().notNull(),
    recipient: text()
      .notNull()
      .references(() => members.id),
    guideId: text()
      .notNull()
      .references(() => playbooks.id, { onDelete: 'cascade' }),
    byId: text()
      .notNull()
      .references(() => members.id),
    body: text().notNull(),
    read: integer({ mode: 'boolean' }).notNull().default(false),
    createdAt,
  },
  (row) => [primaryKey({ columns: [row.id, row.recipient] })],
);

export const onboardingSteps = sqliteTable('onboarding_steps', {
  id,
  enabled: integer({ mode: 'boolean' }).notNull().default(true),
  kind: text({ enum: stepKinds }).notNull().default('custom'),
  playbookId: text().references(() => playbooks.id, { onDelete: 'set null' }),
  position: integer().notNull(),
  title: text().notNull(),
  createdAt,
});

export const onboardingProgress = sqliteTable(
  'onboarding_progress',
  {
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    stepId: text()
      .notNull()
      .references(() => onboardingSteps.id, { onDelete: 'cascade' }),
    createdAt,
  },
  (row) => [primaryKey({ columns: [row.memberId, row.stepId] })],
);

/**
 * A chapter's teams (story 2.6). `nameKey` is the name as two names are compared
 * (`teamNameKey`): its unique index is what keeps a chapter to one team of each name. The team
 * coordinator is one of the team's members, or nobody: a member named on this team, whatever
 * their role in the chapter.
 */
export const teams = sqliteTable('teams', {
  id,
  name: text().notNull(),
  nameKey: text().notNull().unique(),
  purpose: text().notNull(),
  coordinatorId: text().references(() => members.id, { onDelete: 'set null' }),
  createdAt,
  updatedAt: integer({ mode: 'timestamp_ms' }),
});

/**
 * A task (story 3.1): what is to be done, why it matters and what done looks like, with the team
 * whose work it is, its size, the last day to finish it, a day of the chapter's calendar, and a
 * playbook that says how. `state` is where it stands: only an `open` task is on the board, and one
 * says why it matters and what done looks like. `suggestedBy` is the member whose suggestion it
 * was, `publishedBy` who put it on the board, and when, and `decidedBy` who decided against a
 * suggestion, and when: a member's row is never deleted, so each keeps their name. `holderId` is
 * the member who works on it while it is in progress, and `heldAt` since when (story 3.3); both
 * are null while nobody holds it. `snoozedUntil` is until when its holder snoozed the nudges about
 * it (story 3.7), once for each time it is held: null until they do, and null again when it leaves
 * their hands. Nothing deletes a team or a playbook yet; the story that does
 * decides what becomes of the tasks that name it. A row from before story 3.1 is a draft.
 */
export const tasks = sqliteTable('tasks', {
  id,
  title: text().notNull(),
  /** Marked as an example: one of the tasks every chapter starts with, there to show what a clear task looks like. */
  example: integer({ mode: 'boolean' }).notNull().default(false),
  createdAt,
  why: text().notNull().default(''),
  done: text().notNull().default(''),
  teamId: text().references(() => teams.id),
  size: text({ enum: taskSizes }).notNull().default('medium'),
  due: text(),
  playbookId: text().references(() => playbooks.id),
  state: text({ enum: taskStates }).notNull().default('draft'),
  suggestedBy: text().references(() => members.id),
  publishedBy: text().references(() => members.id),
  publishedAt: integer({ mode: 'timestamp_ms' }),
  updatedAt: integer({ mode: 'timestamp_ms' }),
  decidedBy: text().references(() => members.id),
  decidedAt: integer({ mode: 'timestamp_ms' }),
  holderId: text().references(() => members.id),
  heldAt: integer({ mode: 'timestamp_ms' }),
  snoozedUntil: integer({ mode: 'timestamp_ms' }),
  /** Created from a private 1:1 action item (story 11.4): never posted to chapter Slack. */
  fromOneOnOne: integer({ mode: 'boolean' }).notNull().default(false),
});

/**
 * A template (story 3.8): a task's words kept for the next task like it, its title, why it
 * matters, what done looks like, its size, and its team and playbook where it names one; nothing
 * of a task's state, holder, due date or publisher. A chapter has one template of each title,
 * which the unique index holds, so that a menu of them never offers one name twice. `createdBy` is
 * the member who saved it, or nobody for the three every chapter starts with. A deleted template
 * is deleted, and the tasks made from it stand as they are.
 */
export const templates = sqliteTable('templates', {
  id,
  title: text().notNull().unique(),
  why: text().notNull().default(''),
  done: text().notNull().default(''),
  size: text({ enum: taskSizes }).notNull().default('medium'),
  teamId: text().references(() => teams.id),
  playbookId: text().references(() => playbooks.id),
  createdBy: text().references(() => members.id),
  createdAt,
});

/**
 * What happened to a task on the board, in order (story 3.3): who claimed it, who assigned it and
 * to whom, who gave it back and why, who handed it in for review (story 3.4), who approved it or
 * sent it back and with what comment (story 3.5), and (story 3.7) that its holder said they were
 * still on it, or did not answer and the store returned it to Open, both under the holder's name.
 * `detail` is what the kind needs: the holder's id
 * for an assignment, the reason for a task given back, the submission's id for one handed in or
 * approved, the comment for one sent back, nothing for a claim. Who did it is a member's row,
 * which is never deleted, so a name stays under what its owner did. The task's page reads the
 * last reason a task was given back with, the comment it was last sent back with while its holder
 * works on it again, and who approved it; the rest is its history, for the activity to come.
 */
export const taskEvents = sqliteTable('task_events', {
  id,
  taskId: text()
    .notNull()
    .references(() => tasks.id, { onDelete: 'cascade' }),
  memberId: text()
    .notNull()
    .references(() => members.id),
  kind: text({ enum: taskEventKinds }).notNull(),
  detail: text().notNull().default(''),
  viaClaude: integer({ mode: 'boolean' }).notNull().default(false),
  createdAt,
});

/**
 * A comment on a task (story 3.6): plain words, with each mention kept as the member's id in the
 * form `mentionsIn` reads (`@[id]`), so that a name is looked up as it is now. `editedAt` is the one
 * mark an edit leaves: no earlier wording is kept. A deleted comment is deleted. Who wrote it is a
 * member's row, which is never deleted, so a name stays under what its owner wrote.
 */
export const comments = sqliteTable('comments', {
  id,
  taskId: text()
    .notNull()
    .references(() => tasks.id, { onDelete: 'cascade' }),
  memberId: text()
    .notNull()
    .references(() => members.id),
  body: text().notNull(),
  viaClaude: integer({ mode: 'boolean' }).notNull().default(false),
  createdAt,
  editedAt: integer({ mode: 'timestamp_ms' }),
});

/**
 * What a holder handed in for review (story 3.4): a note on what they did and the links that
 * prove it, as they were given. One row for each time a task is sent for review; the newest is
 * the task's submission while it is in review, and the rest its history, for a task sent back and
 * handed in again (story 3.5). Who handed it in is a member's row, which is never deleted.
 */
export const submissions = sqliteTable('submissions', {
  id,
  taskId: text()
    .notNull()
    .references(() => tasks.id, { onDelete: 'cascade' }),
  memberId: text()
    .notNull()
    .references(() => members.id),
  note: text().notNull(),
  links: text({ mode: 'json' }).$type<string[]>().notNull(),
  viaClaude: integer({ mode: 'boolean' }).notNull().default(false),
  createdAt,
});

/**
 * XP, as an append-only ledger (story 3.5; `docs/GAMIFICATION.md`): one row for each award, to one
 * member, with why (`kind`) and, for an award a task earned, which task. Nothing here is ever
 * changed or deleted, and no total is kept: a member's XP is the sum of their rows, so it cannot
 * drift from them. A task earns a member each kind once, which the unique index holds: a second
 * award of the same kind for the same task writes nothing. Focus time's XP has neither a task nor
 * an event: a day's rows of it come to what the day's rule gives (story 8.1, `xp.ts`). A lead's
 * correction is a row like any other, with the lead who made it (`byId`) and their `reason`, which
 * every other kind leaves empty.
 */
export const xpLedger = sqliteTable(
  'xp_ledger',
  {
    id,
    memberId: text()
      .notNull()
      .references(() => members.id),
    amount: integer().notNull(),
    kind: text({ enum: xpKinds }).notNull(),
    taskId: text().references(() => tasks.id),
    eventId: text().references(() => events.id),
    reason: text().notNull().default(''),
    byId: text().references(() => members.id),
    createdAt,
  },
  (row) => [
    uniqueIndex('event_crew_xp_once').on(row.kind, row.eventId, row.memberId),
    uniqueIndex('xp_ledger_once').on(row.kind, row.taskId, row.memberId),
    uniqueIndex('onboarding_xp_once')
      .on(row.memberId)
      .where(sql`kind = 'onboarding'`),
    // A member's own entries by when: their total, their history, their week and a day's focus XP.
    index('xp_ledger_by_member').on(row.memberId, row.createdAt),
  ],
);

/** One cheer per reader and item (the key "cheer"), or an independently keyed written comment. */
export const feedFeedback = sqliteTable(
  'feed_feedback',
  {
    itemId: text().notNull(),
    memberId: text()
      .notNull()
      .references(() => members.id),
    key: text().notNull(),
    body: text(),
    read: integer({ mode: 'boolean' }).notNull().default(false),
    createdAt,
  },
  (row) => [primaryKey({ columns: [row.itemId, row.memberId, row.key] })],
);

/** Only a published event or an explicitly shared session has a publication time. */
export const publications = sqliteTable('publications', {
  id,
  kind: text({ enum: ['event', 'session'] }).notNull(),
  memberId: text()
    .notNull()
    .references(() => members.id),
  title: text().notNull(),
  body: text().notNull(),
  publishedAt: integer({ mode: 'timestamp_ms' }),
});

/**
 * What a member is told (story 3.3, answer A4): a task was assigned to them, a suggestion of
 * theirs was published, (answer A36) a task they held was taken back or given to somebody else
 * (`toId`, null for the other kinds), (story 3.5) their work was approved or sent back, or (story
 * 3.7) a nudge: a task they hold is due, or has gone quiet, or, to its coordinator, went back to
 * Open unanswered. Each row is one member's, read by them alone, and names the task and who did
 * it; a nudge is nobody's doing and names its member as `byId`. `day` is the chapter's day a nudge
 * is for, and null for everything a person did: with the unique index it is what makes a nudge
 * once a day for its task and kind, so that a store that wakes twice writes nothing twice (the
 * index leaves rows with no day alone, as SQLite holds nulls apart). The bell, emails and
 * settings are story 4.4's.
 */
export const notifications = sqliteTable(
  'notifications',
  {
    id,
    memberId: text()
      .notNull()
      .references(() => members.id),
    kind: text({ enum: notificationKinds }).notNull(),
    taskId: text()
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    byId: text()
      .notNull()
      .references(() => members.id),
    toId: text().references(() => members.id),
    read: integer({ mode: 'boolean' }).notNull().default(false),
    day: text(),
    createdAt,
  },
  (row) => [uniqueIndex('notifications_once').on(row.kind, row.taskId, row.memberId, row.day)],
);

export const mailPreferenceRevisions = sqliteTable(
  'mail_preference_revisions',
  {
    memberId: text()
      .notNull()
      .references(() => members.id),
    kind: text({ enum: mailKinds }).notNull(),
    generation: integer().notNull(),
  },
  (row) => [primaryKey({ columns: [row.memberId, row.kind] })],
);

export const mailOff = sqliteTable(
  'mail_off',
  {
    memberId: text()
      .notNull()
      .references(() => members.id),
    kind: text({ enum: mailKinds }).notNull(),
  },
  (row) => [primaryKey({ columns: [row.memberId, row.kind] })],
);

export const mailQueue = sqliteTable('mail_queue', {
  id,
  memberId: text()
    .notNull()
    .references(() => members.id),
  kind: text({ enum: mailKinds }).notNull(),
  path: text().notNull(),
  message: text({ mode: 'json' }).$type<MailMessage>().notNull(),
  createdAt,
  retryAt: integer({ mode: 'timestamp_ms' }),
});

export const digestSchedule = sqliteTable('digest_schedule', {
  memberId: text()
    .primaryKey()
    .references(() => members.id),
  zone: text().notNull(),
  dueAt: integer({ mode: 'timestamp_ms' }).notNull(),
  lastWeek: text(),
});

// A member on a team, and a member's request to join one, are each a pair and named by it: a
// member is on a team once, and asks to join it once.
const ofTeamAndMember = {
  teamId: text()
    .notNull()
    .references(() => teams.id, { onDelete: 'cascade' }),
  memberId: text()
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  createdAt,
};

export const teamMembers = sqliteTable('team_members', ofTeamAndMember, (row) => [
  primaryKey({ columns: [row.teamId, row.memberId] }),
]);

/**
 * Who asked to join a team and is not on it: waiting for an answer (`asked`), or `declined`, which
 * the member is told, and which asking again turns back into `asked`. Accepting removes the row.
 */
export const joinRequests = sqliteTable(
  'join_requests',
  {
    ...ofTeamAndMember,
    status: text({ enum: ['asked', 'declined'] }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }),
  },
  (row) => [primaryKey({ columns: [row.teamId, row.memberId] })],
);

/**
 * The chapter's settings (story 2.8): one row, written as the chapter is started, with what every
 * chapter starts with (`startingSettings`) under its name and in the currency of its home country
 * (answer A50). A chapter that was started before a chapter said its home country has no row
 * until the first change a lead makes, and neither has a demo chapter: until then it has
 * `startingSettings` and the name it was started by, which the directory holds. The name is kept
 * here from then on, and the directory is made to say the same.
 */
export const settings = sqliteTable('settings', {
  id: text({ enum: ['chapter'] }).primaryKey(),
  name: text().notNull(),
  timeZone: text().notNull(),
  weekStart: text({ enum: weekDays }).notNull(),
  currency: text().notNull().default(currencyWithoutHome),
  budgetLimitMinor: integer(),
  accent: text({ enum: accents }).notNull(),
  leaderboard: text({ enum: leaderboards }).notNull(),
  xpSmall: integer().notNull(),
  xpMedium: integer().notNull(),
  xpLarge: integer().notNull(),
  updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});

/**
 * Settings edits, comment deletions, private receipts for revoked registrations, and a lead's
 * correction of XP (story 8.1), by the id of its row in the ledger, which holds the rest.
 */
export type AuditDetail =
  | Pick<SettingChanged, 'setting' | 'from' | 'to'>
  | { taskId: string; authorId: string }
  | { targetId: string; reference: string }
  | { correctionId: string }
  | { slackAction: SlackAuditAction; updates: SlackUpdateKind[] }
  | { importKind: 'members' | 'events'; count: number }
  | { accountDeleted: true }
  | { version: string; recipientCount: number }
  | { targetId: string; from: Role; to: Role }
  | { targetId: string }
  | { role: Role; count: number };

/**
 * The chapter's history: who did what, and when, written in the transaction that does it. `kind`
 * identifies the action. Settings, role/membership, invitation (without email), XP correction and
 * moderation history are shown to chapter leads. A private `membership-removed` receipt keeps the
 * target member and redemption reference without a contact address.
 * The actor's member row remains present after their membership changes.
 */
export const auditLog = sqliteTable('audit_log', {
  id,
  memberId: text()
    .notNull()
    .references(() => members.id),
  kind: text({
    enum: [
      'setting',
      'comment-deleted',
      'membership-removed',
      'xp-corrected',
      'slack-changed',
      'members-imported',
      'events-imported',
      'account-deleted',
      'release-notes-sent',
      'role-changed',
      'membership-paused',
      'membership-resumed',
      'member-removed',
      'invitation-sent',
      'invitation-cancelled',
    ],
  }).notNull(),
  detail: text({ mode: 'json' }).$type<AuditDetail>().notNull(),
  createdAt,
});

/** The proposer and the original currency stay with an idea throughout its review. */
export const proposals = sqliteTable(
  'proposals',
  {
    id,
    proposerId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    goal: text().notNull(),
    audience: text().notNull(),
    needs: text().notNull(),
    roughDate: text().notNull(),
    budgetMinor: integer().notNull(),
    currency: text().notNull(),
    version: integer().notNull().default(0),
    firstLeadId: text().references(() => members.id),
    lastDecision: text(),
    status: text({ enum: proposalStatuses }).notNull().default('proposed'),
    createdAt,
  },
  (row) => [index('proposals_by_proposer').on(row.proposerId, row.createdAt)],
);

export const proposalComments = sqliteTable(
  'proposal_comments',
  {
    id,
    proposalId: text()
      .notNull()
      .references(() => proposals.id, { onDelete: 'cascade' }),
    authorId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    body: text().notNull(),
    createdAt,
  },
  (row) => [index('comments_by_proposal').on(row.proposalId, row.createdAt)],
);

/** Scheduled events in this chapter. A draft has no publication time. */
export const events = sqliteTable('events', {
  id,
  creationTitle: text(),
  approvedBudgetMinor: integer(),
  budgetCurrency: text().notNull().default(currencyWithoutHome),
  version: integer().notNull().default(0),
  ownerId: text()
    .notNull()
    .references(() => members.id),
  title: text().notNull(),
  description: text().notNull(),
  location: text().notNull(),
  audience: text().notNull(),
  startsAt: integer({ mode: 'timestamp_ms' }).notNull(),
  endsAt: integer({ mode: 'timestamp_ms' }).notNull(),
  publishedAt: integer({ mode: 'timestamp_ms' }),
  capacity: integer().notNull(),
  importedAttendance: integer(),
  importedSignups: integer(),
});

export const signups = sqliteTable(
  'signups',
  {
    eventId: text()
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    memberId: text()
      .notNull()
      .references(() => members.id),
    status: text({ enum: ['confirmed', 'waiting'] }).notNull(),
    deviceZone: text(),
    createdAt,
  },
  (row) => [primaryKey({ columns: [row.eventId, row.memberId] })],
);

/** A recipient's reminder and its read receipt survive retries and a cancelled signup. */
export const eventReminders = sqliteTable(
  'event_reminders',
  {
    id,
    eventId: text()
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    memberId: text()
      .notNull()
      .references(() => members.id),
    createdAt,
    read: integer({ mode: 'boolean' }).notNull().default(false),
  },
  (r) => [uniqueIndex('event_reminders_once').on(r.memberId, r.eventId)],
);

/** A person at the door stays counted even if their reservation is later released. */
export const eventAttendance = sqliteTable(
  'event_attendance',
  {
    eventId: text()
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    memberId: text()
      .notNull()
      .references(() => members.id),
  },
  (row) => [primaryKey({ columns: [row.eventId, row.memberId] })],
);

export const eventWraps = sqliteTable('event_wraps', {
  eventId: text()
    .primaryKey()
    .references(() => events.id),
  attended: integer().notNull(),
  worked: text().notNull(),
  change: text().notNull(),
  publishedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});

export const eventRoles = sqliteTable('event_roles', {
  id,
  eventId: text()
    .notNull()
    .references(() => events.id),
  name: text().notNull(),
  holderId: text().references(() => members.id),
});
export const eventBudgetLines = sqliteTable('event_budget_lines', {
  id,
  eventId: text()
    .notNull()
    .references(() => events.id),
  name: text().notNull(),
  planned: integer().notNull(),
  spent: integer().notNull(),
});
export const eventTasks = sqliteTable(
  'event_tasks',
  {
    taskId: text()
      .primaryKey()
      .references(() => tasks.id),
    eventId: text()
      .notNull()
      .references(() => events.id),
    item: text().notNull(),
  },
  (row) => [uniqueIndex('event_checklist_item').on(row.eventId, row.item)],
);

/**
 * A member's focus session (story 7.1), which is theirs alone. `label` is what it is on: their
 * words, or the title of the task they picked as it read at the start, with the task in `taskId`.
 * `minutes` is its length, or null for no limit. The store keeps times and no state: the start,
 * since when it is paused (`pausedAt`) and how long it stood paused before (`pausedMs`), from which
 * the one rule (`focusAt`, in `packages/shared`) says where it stands at any moment. An ended
 * session has `endedAt` and `workedSeconds`, the time it counted, or its member's own answer when
 * it was stopped after four hours; since story 7.2 also `done`, its member's one line on what got
 * done, and `shared`, whether they told the feed, which is a row of `publications` beside it. A
 * session that ended under five minutes is no row at all. A member has one session that has not
 * ended, which the first index holds.
 */
export const focusSessions = sqliteTable(
  'focus_sessions',
  {
    id,
    memberId: text()
      .notNull()
      .references(() => members.id),
    label: text().notNull(),
    taskId: text().references(() => tasks.id),
    minutes: integer().$type<FocusLength>(),
    startedAt: integer({ mode: 'timestamp_ms' }).notNull(),
    pausedAt: integer({ mode: 'timestamp_ms' }),
    pausedMs: integer().notNull().default(0),
    endedAt: integer({ mode: 'timestamp_ms' }),
    workedSeconds: integer(),
    done: text(),
    shared: integer({ mode: 'boolean' }).notNull().default(false),
  },
  (row) => [
    uniqueIndex('focus_session_current')
      .on(row.memberId)
      .where(sql`ended_at is null`),
    index('focus_sessions_by_member').on(row.memberId, row.startedAt),
  ],
);

/**
 * A member's weekly focus goal, in whole hours (story 7.4), which is theirs alone: a row once they
 * set one, and until then the goal every member starts with (`focusGoalHours` in
 * `packages/shared`). It is a table of its own, and no column of the member, so that nothing that
 * reads a member can tell it to anybody else.
 */
export const weeklyGoals = sqliteTable('weekly_goals', {
  memberId: text()
    .primaryKey()
    .references(() => members.id),
  hours: integer().notNull(),
});

/**
 * A member's own choice about Rank, the week's board (story 8.2): on it, or off it. No row is no
 * choice yet, which the chapter's setting reads as it says (`listedOnRank`). A table of its own,
 * like the weekly goal, so that nothing that reads a member tells anybody else.
 */
export const rankChoices = sqliteTable('rank_choices', {
  memberId: text()
    .primaryKey()
    .references(() => members.id),
  takingPart: integer({ mode: 'boolean' }).notNull(),
});

/**
 * A season of Rank (story 8.4): its name, its first and last days on the chapter's calendar, and
 * the two moments it counts XP between, kept as it starts, so that a later change of the time zone
 * moves neither. It counts from its first day, or from the moment it was started where that is
 * later, until its last day ends or a lead ends it, which moves `endsAt` and `lastDay` to then.
 * Nothing of a member is kept here: a season's board is read from the ledger between its moments,
 * which an ended season fixes for good, as the ledger is only ever added to and dated as written.
 */
export const seasons = sqliteTable('seasons', {
  id,
  name: text().notNull(),
  firstDay: text().notNull(),
  lastDay: text().notNull(),
  startsAt: integer({ mode: 'timestamp_ms' }).notNull(),
  endsAt: integer({ mode: 'timestamp_ms' }).notNull(),
  createdAt,
});

/**
 * A perk a lead listed (story 8.5): its name, what it is, and how to qualify, by a role (`role`)
 * or by XP in the season that runs (`xp`), one of the two and never both.
 */
export const perks = sqliteTable('perks', {
  id,
  name: text().notNull(),
  what: text().notNull(),
  role: text({ enum: roles }),
  xp: integer(),
  byId: text()
    .notNull()
    .references(() => members.id),
  createdAt,
});

/**
 * A member's request for a perk, once for each perk and member: when they asked, and the lead who
 * confirmed it and when, until then nobody. The app records it, and hands out nothing.
 */
export const perkRequests = sqliteTable(
  'perk_requests',
  {
    id,
    perkId: text()
      .notNull()
      .references(() => perks.id),
    memberId: text()
      .notNull()
      .references(() => members.id),
    createdAt,
    confirmedAt: integer({ mode: 'timestamp_ms' }),
    confirmedById: text().references(() => members.id),
  },
  (row) => [uniqueIndex('perk_requests_once').on(row.perkId, row.memberId)],
);

/**
 * A member's own edits to their Growth contribution record (story 9.1): rewritten wording in
 * their own words (`customText`) and whether a line is hidden (`hidden`). Kept in a table of its
 * own so nothing that reads members can leak private record edits.
 */
export const recordEntries = sqliteTable(
  'record_entries',
  {
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    entryKey: text().notNull(),
    customText: text(),
    hidden: integer({ mode: 'boolean' }).notNull().default(false),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (row) => [primaryKey({ columns: [row.memberId, row.entryKey] })],
);

/**
 * Which active chapter leads a member has explicitly chosen to share their Growth record with
 * (story 9.1). Private by default: nobody sees a member's record without a row here and an active
 * lead role.
 */
export const recordShares = sqliteTable(
  'record_shares',
  {
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    leadId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    createdAt,
  },
  (row) => [primaryKey({ columns: [row.memberId, row.leadId] })],
);

/**
 * Previous chapter roles held by a member (story 9.1), recorded whenever a lead changes a
 * member's role so "roles I held" keeps earlier chapter roles as well as the current one.
 */
export const memberRoleHistory = sqliteTable(
  'member_role_history',
  {
    id,
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    role: text({ enum: roles }).notNull(),
    startedAt: integer({ mode: 'timestamp_ms' }).notNull(),
    endedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (row) => [index('member_role_history_by_member').on(row.memberId, row.endedAt)],
);

/**
 * A member's personal season goals (story 9.2): up to three per member for the active season
 * (`seasonId`, or null when no season runs). Private to the member by default (`sharedWithLeads`
 * is false); only chapter leads read goals where `sharedWithLeads` is true.
 */
export const goals = sqliteTable(
  'goals',
  {
    id,
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    clientId: text(),
    seasonId: text().references(() => seasons.id, { onDelete: 'set null' }),
    title: text().notNull(),
    note: text().notNull().default(''),
    sharedWithLeads: integer({ mode: 'boolean' }).notNull().default(false),
    createdAt,
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (row) => [
    index('goals_by_member_season').on(row.memberId, row.seasonId, row.createdAt),
    uniqueIndex('goals_by_member_client').on(row.memberId, row.clientId),
  ],
);

/** On-board chapter tasks that a member linked to one of their goals (story 9.2). */
export const goalTasks = sqliteTable(
  'goal_tasks',
  {
    goalId: text()
      .notNull()
      .references(() => goals.id, { onDelete: 'cascade' }),
    taskId: text()
      .notNull()
      .references(() => tasks.id, { onDelete: 'cascade' }),
    createdAt,
  },
  (row) => [primaryKey({ columns: [row.goalId, row.taskId] })],
);

/**
 * A 1:1 between one lead and one member of the chapter (story 9.3). Private to those two
 * participants alone (`leadId` and `memberId`): nobody else in the chapter, other leads included,
 * can list, open, read or edit it. `date` is a day on the chapter's calendar (`YYYY-MM-DD`).
 * `agenda` and `notes` are shared plain text edited by either participant; there is no private
 * section.
 */
export const oneOnOnes = sqliteTable(
  'one_on_ones',
  {
    id,
    leadId: text()
      .notNull()
      .references(() => members.id),
    memberId: text()
      .notNull()
      .references(() => members.id),
    date: text().notNull(),
    agenda: text().notNull().default(''),
    notes: text().notNull().default(''),
    createdAt,
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (row) => [
    index('one_on_ones_by_lead').on(row.leadId, row.date),
    index('one_on_ones_by_member').on(row.memberId, row.date),
  ],
);

/**
 * An action item recorded inside a 1:1 (story 9.3). Private to the 1:1's two participants.
 * Turning it into a task links `taskId` (and records `taskRequestId` for idempotency) so it
 * cannot be duplicated on double-click or retry; the task itself is a normal chapter task on
 * the board and holds no pointer back to the 1:1.
 */
export const oneOnOneActionItems = sqliteTable(
  'one_on_one_action_items',
  {
    id,
    oneOnOneId: text()
      .notNull()
      .references(() => oneOnOnes.id, { onDelete: 'cascade' }),
    text: text().notNull(),
    taskId: text().references(() => tasks.id),
    taskRequestId: text(),
    createdById: text()
      .notNull()
      .references(() => members.id),
    createdAt,
  },
  (row) => [index('one_on_one_action_items_by_one_on_one').on(row.oneOnOneId, row.createdAt)],
);

/**
 * An opportunity shared in the chapter (story 9.4; R21): job, internship, grant or course, with
 * its web address and closing date on the chapter's calendar. It stays listed through closingDate
 * and leaves the list once the chapter's today is strictly after closingDate.
 */
export const opportunities = sqliteTable(
  'opportunities',
  {
    id,
    title: text().notNull(),
    kind: text({ enum: opportunityKinds }).notNull(),
    link: text().notNull(),
    closingDate: text().notNull(),
    postedById: text()
      .notNull()
      .references(() => members.id),
    createdAt,
  },
  (row) => [index('opportunities_by_closing').on(row.closingDate, row.createdAt)],
);

/**
 * Opportunities a member saved for themselves (story 9.4): private to the member, never shown
 * to anybody else in the chapter, and removed when the member is removed.
 */
export const opportunitySaves = sqliteTable(
  'opportunity_saves',
  {
    opportunityId: text()
      .notNull()
      .references(() => opportunities.id, { onDelete: 'cascade' }),
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    createdAt,
  },
  (row) => [primaryKey({ columns: [row.opportunityId, row.memberId] })],
);

/**
 * App feedback sent by a chapter member (story 10.1; R22) and triaged by chapter leads in story
 * 10.2. Server-generated `id` plus unique `(member_id, client_id)` idempotency prevents any
 * cross-member UUID collision oracle while keeping retries idempotent.
 */
export const feedback = sqliteTable(
  'feedback',
  {
    id,
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    clientId: text().notNull(),
    kind: text({ enum: feedbackKinds }).notNull(),
    body: text().notNull(),
    page: text().notNull(),
    appVersion: text().notNull(),
    status: text({ enum: feedbackStatuses }).notNull().default('new'),
    reply: text(),
    repliedAt: integer({ mode: 'timestamp_ms' }),
    repliedBy: text().references(() => members.id, { onDelete: 'set null' }),
    shareNameWithMaintainers: integer({ mode: 'boolean' }).notNull().default(false),
    passedToMaintainersAt: integer({ mode: 'timestamp_ms' }),
    maintainerDeliveredAt: integer({ mode: 'timestamp_ms' }),
    createdAt,
  },
  (row) => [
    uniqueIndex('feedback_by_member_client').on(row.memberId, row.clientId),
    index('feedback_by_member_created').on(row.memberId, row.createdAt),
    index('feedback_by_created').on(row.createdAt),
  ],
);

/**
 * A chapter's partner or sponsor organisation in the partnerships pipeline (stories 10.4 & 10.5;
 * R24). Accessible only to chapter leads and active members of the chapter's Partnerships team.
 */
export const partners = sqliteTable(
  'partners',
  {
    id,
    name: text().notNull(),
    nameKey: text().notNull().unique(),
    stage: text({ enum: partnerStages }).notNull().default('lead'),
    ask: text().notNull().default(''),
    ownerId: text().references(() => members.id, { onDelete: 'set null' }),
    tier: text().notNull().default(''),
    supportKind: text({ enum: partnerSupportKinds }),
    supportAmountMinor: integer(),
    supportCurrency: text(),
    supportInKind: text().notNull().default(''),
    promises: text().notNull().default(''),
    renewalDate: text(),
    nextStep: text().notNull().default(''),
    nextStepDate: text(),
    createdById: text()
      .notNull()
      .references(() => members.id),
    createdAt,
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (row) => [
    index('partners_by_stage').on(row.stage, row.updatedAt),
    index('partners_by_owner').on(row.ownerId),
  ],
);

/**
 * A business contact for a partner organisation (story 10.4; NF2). Stores business contact
 * details only, with mandatory provenance (`source`) and optional `lastContactedAt`. Deleted
 * permanently on request; contacts with 24 months of no activity are flagged for deletion review.
 */
export const partnerContacts = sqliteTable(
  'partner_contacts',
  {
    id,
    partnerId: text()
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    role: text().notNull().default(''),
    email: text().notNull().default(''),
    source: text().notNull(),
    lastContactedAt: text(),
    createdAt,
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (row) => [index('partner_contacts_by_partner').on(row.partnerId, row.createdAt)],
);

/**
 * A logged contact interaction with a partner organisation (story 10.5; AC4). Kept independent of
 * `partner_contacts` so deleting a personal contact never breaks contact history or leaks PII.
 */
export const partnerContactLogs = sqliteTable(
  'partner_contact_logs',
  {
    id,
    partnerId: text()
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    contactDate: text().notNull(),
    summary: text().notNull(),
    loggedByMemberId: text()
      .notNull()
      .references(() => members.id),
    createdAt,
  },
  (row) => [
    index('partner_contact_logs_by_partner').on(row.partnerId, row.contactDate, row.createdAt),
  ],
);

export const partnerReminderKinds = ['next_step_overdue', 'renewal_soon'] as const;
export type PartnerReminderKind = (typeof partnerReminderKinds)[number];

/**
 * Deduplicated in-app reminders for partner owners: overdue next steps (AC2) and 60-day renewal
 * reminders for committed partners (AC3). Unique on `(partnerId, memberId, kind, targetDate)` so
 * repeated reads or alarms never duplicate the same notice while updating the target date fires
 * fresh reminders when due.
 */
export const partnerReminders = sqliteTable(
  'partner_reminders',
  {
    id,
    partnerId: text()
      .notNull()
      .references(() => partners.id, { onDelete: 'cascade' }),
    memberId: text()
      .notNull()
      .references(() => members.id),
    kind: text({ enum: partnerReminderKinds }).notNull(),
    targetDate: text().notNull(),
    createdAt,
    read: integer({ mode: 'boolean' }).notNull().default(false),
  },
  (row) => [
    uniqueIndex('partner_reminders_once').on(row.partnerId, row.memberId, row.kind, row.targetDate),
    index('partner_reminders_by_member').on(row.memberId, row.createdAt),
  ],
);

/**
 * Per-actor idempotency keys for partner writes (create, add contact, contact log, import),
 * avoiding client entity UUIDs and cross-caller UUID oracles while keeping retries safe.
 */
export const partnerRequests = sqliteTable(
  'partner_requests',
  {
    actorId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    kind: text().notNull(),
    requestId: text().notNull(),
    partnerId: text(),
    resultId: text().notNull(),
    createdAt,
  },
  (row) => [primaryKey({ columns: [row.actorId, row.kind, row.requestId] })],
);

/**
 * Notifications sent to a feedback item's sender when a chapter lead changes its status
 * (story 10.2; R22). Separate from task `notifications` (which require a task FK) and cleared
 * when the feedback item or sender is deleted.
 */
export const feedbackNotifications = sqliteTable(
  'feedback_notifications',
  {
    id,
    feedbackId: text()
      .notNull()
      .references(() => feedback.id, { onDelete: 'cascade' }),
    memberId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    byId: text()
      .notNull()
      .references(() => members.id),
    status: text({ enum: feedbackStatuses }).notNull(),
    read: integer({ mode: 'boolean' }).notNull().default(false),
    createdAt,
  },
  (row) => [index('feedback_notifications_by_member').on(row.memberId, row.read, row.createdAt)],
);

/**
 * Chapter Slack webhook configuration (story 11.4; N3). One row per chapter (`id = 'chapter'`).
 * The raw `webhookUrl` stays inside the chapter store and is never returned unmasked on reads.
 */
export const slackConfig = sqliteTable('slack_config', {
  id,
  webhookUrl: text(),
  taskPublished: integer({ mode: 'boolean' }).notNull().default(true),
  taskCompleted: integer({ mode: 'boolean' }).notNull().default(true),
  eventPublished: integer({ mode: 'boolean' }).notNull().default(true),
  playbookPublished: integer({ mode: 'boolean' }).notNull().default(true),
  updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});

/**
 * Chapter-scoped Slack outbox and delivery log (story 11.4; N3). Public chapter updates and
 * lead-triggered test posts are enqueued inside chapter transactions and delivered by the DO alarm
 * via `SlackAdapter`. Never stores the webhook URL or private chapter data.
 */
export const slackPosts = sqliteTable(
  'slack_posts',
  {
    id,
    kind: text({ enum: slackPostKinds }).notNull(),
    text: text().notNull(),
    status: text({ enum: slackPostStatuses }).notNull().default('queued'),
    attempts: integer().notNull().default(0),
    retryAt: integer({ mode: 'timestamp_ms' }),
    deliveredAt: integer({ mode: 'timestamp_ms' }),
    createdAt,
  },
  (row) => [
    index('slack_posts_by_status').on(row.status, row.retryAt, row.createdAt),
    index('slack_posts_by_created').on(row.createdAt),
  ],
);

/**
 * External file or document links attached to a task, playbook or event (story 11.6; R5).
 * Files stay where they live: only the validated http(s) URL and editable title are stored.
 * `addedByMemberId` uses ON DELETE SET NULL so shared chapter links stay intact when a member leaves.
 */
export const fileLinks = sqliteTable(
  'file_links',
  {
    id,
    targetKind: text({ enum: fileLinkTargetKinds }).notNull(),
    targetId: text().notNull(),
    url: text().notNull(),
    title: text().notNull(),
    addedByMemberId: text().references(() => members.id, { onDelete: 'set null' }),
    clientId: text().notNull(),
    createdAt,
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (row) => [
    uniqueIndex('file_links_by_member_client').on(row.addedByMemberId, row.clientId),
    index('file_links_by_target').on(row.targetKind, row.targetId, row.createdAt),
  ],
);

/** Stored idempotent response for a confirmed members or past-events import (story 11.5; N4). */
export type ImportRequestResult =
  | { kind: 'members'; fingerprint: string; invitedCount: number }
  | {
      kind: 'events';
      fingerprint: string;
      importedCount: number;
      events: {
        id: string;
        title: string;
        date: string;
        attendance: number;
        signups: number | null;
      }[];
    };

/**
 * Per-actor idempotency keys for chapter data imports (story 11.5; N4), preventing duplicate
 * invitations or duplicate historical events on retry without any cross-user UUID oracle.
 */
export const importRequests = sqliteTable(
  'import_requests',
  {
    actorId: text()
      .notNull()
      .references(() => members.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['members', 'events'] }).notNull(),
    requestId: text().notNull(),
    result: text({ mode: 'json' }).$type<ImportRequestResult>().notNull(),
    createdAt,
  },
  (row) => [primaryKey({ columns: [row.actorId, row.kind, row.requestId] })],
);

/**
 * Opt-in subscription for chapter release notes emails (story 12.3; R27).
 * Row presence means the member opted in; default for all existing and new members is OFF.
 * Cleared on member removal so removed members never retain an opt-in row.
 */
export const releaseNoteOptIns = sqliteTable('release_note_opt_ins', {
  memberId: text()
    .primaryKey()
    .references(() => members.id, { onDelete: 'cascade' }),
  updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
});

/**
 * Record of release notes emails sent in this chapter (story 12.3; R27).
 * Keyed by `version` so each release can be sent at most once per chapter.
 */
export const releaseNoteSends = sqliteTable('release_note_sends', {
  version: text().primaryKey(),
  sentByMemberId: text().references(() => members.id, { onDelete: 'set null' }),
  recipientCount: integer().notNull(),
  sentAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
