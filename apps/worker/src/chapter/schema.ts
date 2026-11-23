import { memberStatuses, roles } from '@nucleate/shared';
import { customType, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const id = text().primaryKey();
const createdAt = integer({ mode: 'timestamp_ms' }).notNull();

const skills = () => text({ mode: 'json' }).$type<string[]>().notNull().default([]);

/**
 * A member and their profile in this chapter (story 2.4). A profile is a membership's, not a
 * person's: what somebody says of themselves in one chapter is that chapter's alone. `name` is
 * empty until the member has said it, on their first sign-in. `email` is the address they were
 * invited by, shown to the other members only when `showEmail` says so. `timeZone` is null until
 * they choose one. A member who is removed keeps their row, their name and their id, marked
 * `removed`, so that what they did stays under their name (story 2.5); the rest of their profile
 * goes with them.
 */
export const members = sqliteTable('members', {
  id,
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

// Playbooks, the onboarding checklist and tasks, as far as a new chapter's starting content needs
// them (story 2.2). Epics 3 and 5 own them and add what a task and a playbook really hold.
export const playbooks = sqliteTable('playbooks', {
  id,
  title: text().notNull(),
  body: text().notNull(),
  createdAt,
});

export const onboardingSteps = sqliteTable('onboarding_steps', {
  id,
  position: integer().notNull(),
  title: text().notNull(),
  createdAt,
});

export const tasks = sqliteTable('tasks', {
  id,
  title: text().notNull(),
  /** Marked as an example: there to show what a clear task looks like, and the chapter's to change or remove. */
  example: integer({ mode: 'boolean' }).notNull().default(false),
  createdAt,
});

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
