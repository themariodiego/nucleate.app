import { mailKinds, type MailMessage } from '@nucleate/shared';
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
 * A sign-in link that has been asked for and not yet opened. This table keeps a hash of its token,
 * and a link is deleted when it is opened, so it works once. The token itself is in the link, and
 * the link is in the `outbox`, below, and nowhere else.
 */
export const loginTokens = sqliteTable('login_tokens', {
  tokenHash: text().primaryKey(),
  userId: text()
    .notNull()
    .references(() => users.id),
  /** Fifteen minutes after the link was asked for. */
  expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
  createdAt,
});

/**
 * An invitation that was sent and has not been opened: to whom, into which chapter, and until
 * when. It is deleted when it is opened, so it works once. Only a hash of its token is kept, as
 * of a sign-in link's; the role the person is invited to is the chapter's to keep, in its store.
 */
export const invitations = sqliteTable('invitations', {
  tokenHash: text().primaryKey(),
  /**
   * The invitation's id in its chapter's store, which is how a lead names one to send it again or
   * cancel it. One row for each: sending again puts a new row in the old one's place. A row from
   * before story 2.3 has none; it is a first lead's, whose chapter has no lead yet to list it.
   */
  invitationId: text().unique(),
  email: text().notNull(),
  chapterId: text()
    .notNull()
    .references(() => chapters.id),
  /** Fourteen days after the invitation was sent. */
  expiresAt: integer({ mode: 'timestamp_ms' }).notNull(),
  createdAt,
});

/**
 * The emails that are written and never sent: to whom, and the link it carries, whole, a sign-in
 * link's or an invitation's. A row is a link that works, so it has rows only where auth/outbox.ts
 * says: in the local app, where a test reads them, and on the preview, where it is the demo inbox
 * (demo/inbox.ts), with rows to demo addresses only, read behind the demo door's code and emptied
 * by each deploy's reset. Rows older than fifteen minutes go when the next sign-in link is asked
 * for, an invitation's row with them.
 */
export type OutboxMessage =
  | (MailMessage & { stop: string })
  | {
      kind: 'maintainer-feedback';
      summary: string;
      sections: { heading: string; lines: string[] }[];
    }
  | {
      kind: 'release-notes';
      version: string;
      subject: string;
      summary: string;
      sections: { heading: string; lines: string[] }[];
    };

export const outbox = sqliteTable('outbox', {
  id: text().primaryKey(),
  to: text().notNull(),
  link: text().notNull(),
  message: text({ mode: 'json' }).$type<OutboxMessage>(),
  createdAt,
});

// Survives the demo inbox's fifteen-minute window: a signed-out link can still stop its own
// category. The delivery id also acknowledges retries after the chapter lost the first reply.
export const mailReceipts = sqliteTable('mail_receipts', {
  id: text().primaryKey(),
  stopHash: text().notNull().unique(),
  chapterId: text().notNull(),
  userId: text().notNull(),
  kind: text({ enum: mailKinds }).notNull(),
});

/** Only unapplied choices remain; AUTOINCREMENT never reuses an acknowledged generation. */
export const mailPreferenceIntents = sqliteTable(
  'mail_preference_intents',
  {
    id: integer().primaryKey({ autoIncrement: true }),
    chapterId: text().notNull(),
    userId: text().notNull(),
    kind: text({ enum: mailKinds }).notNull(),
    enabled: integer({ mode: 'boolean' }).notNull(),
  },
  (row) => [index('mail_preference_intents_scope').on(row.chapterId, row.userId, row.kind)],
);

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
 * A browser that typed the demo door's code, on the preview. Only a hash is kept, of its proof and
 * the code together: the proof itself is in the browser's cookie alone, and a new code ends them all.
 */
export const demoDevices = sqliteTable('demo_devices', {
  proofHash: text().primaryKey(),
  createdAt,
});

/**
 * Fixed-window rate-limit counters for sign-in links, invitations and the Claude connector
 * (story 12.8). Every bucket key holds hashed identifiers only — never raw emails or IP addresses.
 */
export const rateLimits = sqliteTable(
  'rate_limits',
  {
    bucket: text().primaryKey(),
    count: integer().notNull(),
    resetAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('rate_limits_reset_at').on(table.resetAt)],
);
