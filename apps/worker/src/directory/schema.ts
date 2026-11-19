import { integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const createdAt = integer({ mode: 'timestamp_ms' }).notNull();

export const users = sqliteTable('users', {
  id: text().primaryKey(),
  email: text().notNull().unique(),
  createdAt,
});

export const chapters = sqliteTable('chapters', {
  id: text().primaryKey(),
  slug: text().notNull().unique(),
  name: text().notNull(),
  createdAt,
});

export const memberships = sqliteTable(
  'memberships',
  {
    userId: text()
      .notNull()
      .references(() => users.id),
    chapterId: text()
      .notNull()
      .references(() => chapters.id),
    createdAt,
  },
  (table) => [primaryKey({ columns: [table.userId, table.chapterId] })],
);

/** A signed-in browser. Only a hash of the session's id is kept: the id itself is in the cookie alone. */
export const sessions = sqliteTable('sessions', {
  idHash: text().primaryKey(),
  userId: text()
    .notNull()
    .references(() => users.id),
  /** Thirty days after the session was last used. */
  expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
  createdAt,
});
