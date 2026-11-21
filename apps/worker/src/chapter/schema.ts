import { roles } from '@nucleate/shared';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const members = sqliteTable('members', {
  id: text().primaryKey(),
  userId: text().notNull().unique(),
  name: text().notNull(),
  role: text({ enum: roles }).notNull(),
  createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
});
