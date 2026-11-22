import { roles } from '@nucleate/shared';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const id = text().primaryKey();
const createdAt = integer({ mode: 'timestamp_ms' }).notNull();

export const members = sqliteTable('members', {
  id,
  userId: text().notNull().unique(),
  name: text().notNull(),
  role: text({ enum: roles }).notNull(),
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
