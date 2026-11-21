import { and, asc, eq, gt, isNull, lte, or, sql } from 'drizzle-orm';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { connectorRecords as records } from '../directory/schema';

/** What the OAuth library asks of the place it keeps a record in, beside the record itself. */
interface Kept {
  /** Seconds from now until the record ends. */
  expirationTtl?: number;
  /** When the record ends, in seconds since 1970. */
  expiration?: number;
  /** What the library finds the record by without reading it. */
  metadata?: unknown;
}

/** The most records one listing answers with, as in the store the library was written for. */
const pageSize = 1000;

/**
 * Where the connector's OAuth library keeps its records: in the directory.
 *
 * The library was written for Cloudflare's KV, and asks for it as `OAUTH_KV`. This is the part of
 * KV that it uses (`get`, `put`, `delete`, `list`), kept in a table of the directory instead
 * (decision S17, docs/spikes/na-18-connector.md). The directory is stored in the EU, which KV
 * cannot promise, and it answers with what was last written: a code that was used, or an approval
 * that was withdrawn, is gone for the very next request. KV may take a minute.
 *
 * A record that has ended is never answered with, and is deleted when the next one is written.
 */
export function connectorRecords(env: Env) {
  const directory = openDirectory(env);
  const alive = () => or(isNull(records.expiresAt), gt(records.expiresAt, clock.now()));
  return {
    async get(key: string, as?: { type: 'json' }): Promise<unknown> {
      const found = await directory
        .select({ value: records.value })
        .from(records)
        .where(and(eq(records.key, key), alive()))
        .get();
      if (!found) return null;
      return as?.type === 'json' ? (JSON.parse(found.value) as unknown) : found.value;
    },

    async put(key: string, value: string, { expirationTtl, expiration, metadata }: Kept = {}) {
      const now = clock.now();
      const ends = expiration ?? (expirationTtl && now.getTime() / 1000 + expirationTtl);
      const record = {
        value,
        metadata: metadata === undefined ? null : JSON.stringify(metadata),
        expiresAt: ends ? new Date(ends * 1000) : null,
      };
      await directory.batch([
        directory.delete(records).where(lte(records.expiresAt, now)),
        directory
          .insert(records)
          .values({ key, ...record })
          .onConflictDoUpdate({ target: records.key, set: record }),
      ]);
    },

    async delete(key: string) {
      await directory.delete(records).where(eq(records.key, key));
    },

    /** The records whose key starts with `prefix`, in the order of their keys, a page at a time. */
    async list({ prefix = '', limit = pageSize, cursor = '' } = {}) {
      // By the letters themselves, capitals apart: one member's records are never listed for another.
      const starts = sql`substr(${records.key}, 1, length(${prefix})) = ${prefix}`;
      const found = await directory
        .select()
        .from(records)
        .where(and(starts, gt(records.key, cursor), alive()))
        .orderBy(asc(records.key))
        .limit(limit + 1);
      const page = found.slice(0, limit);
      const more = found.length > limit;
      return {
        keys: page.map(({ key, metadata, expiresAt }) => ({
          name: key,
          ...(metadata !== null && { metadata: JSON.parse(metadata) as unknown }),
          ...(expiresAt && { expiration: Math.floor(expiresAt.getTime() / 1000) }),
        })),
        list_complete: !more,
        ...(more && { cursor: page.at(-1)?.key }),
      };
    },
  };
}
