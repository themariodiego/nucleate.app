import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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

/**
 * What the connector's OAuth library keeps: the clients that registered, each member's approval,
 * the tokens it gave out, and the consent pages that are open. The library writes these itself,
 * each under a key of its own; the app adds one, whom an open consent page was opened for
 * (connector/consent.ts). No record holds a token, a code or a secret: only their hashes, and
 * what an approval is for, encrypted with a key that the token alone unwraps. An approval's record
 * names the member and the chapter by their ids, and nothing a person could read.
 */
export const connectorRecords = sqliteTable(
  'connector_records',
  {
    key: text().primaryKey(),
    value: text().notNull(),
    /** What the library keeps beside a record to find it by, as JSON. */
    metadata: text(),
    /** When the record ends. A record that never ends has none. */
    expiresAt: integer({ mode: 'timestamp_ms' }),
  },
  // Every write forgets the records that have ended, and finds them by this.
  (table) => [index('connector_records_expires_at').on(table.expiresAt)],
);

/**
 * How often something that must not be guessed at was tried since a moment, by everybody together.
 * The demo door's code is the one thing counted so far (demo/door-code.ts).
 */
export const tries = sqliteTable('tries', {
  what: text().primaryKey(),
  /** When the first try that is still counted was made, in milliseconds since 1970. */
  since: integer().notNull(),
  count: integer().notNull(),
});

/**
 * A browser that typed the demo door's code, on the preview. Only a hash is kept, of its proof and
 * the code together: the proof itself is in the browser's cookie alone, and a new code ends them all.
 */
export const demoDevices = sqliteTable('demo_devices', {
  proofHash: text().primaryKey(),
  createdAt,
});
