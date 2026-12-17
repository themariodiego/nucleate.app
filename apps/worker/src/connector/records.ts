import { and, asc, eq, gt, gte, isNull, lt, lte, or, sql } from 'drizzle-orm';
import { hashOf, newId } from '../auth/session';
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
 * The first key after every key that starts with `prefix`, in the order the directory keeps keys
 * in, which is by the numbers of their letters. None when no key comes after them.
 */
function afterAll(prefix: string): string | undefined {
  const letters = Array.from(prefix);
  // Nothing comes after the last letter there is: the letter before it is the one to move on from.
  while (letters.at(-1) === '\u{10FFFF}') letters.pop();
  const last = letters.pop()?.codePointAt(0);
  if (last === undefined) return undefined;
  // U+D800 to U+DFFF are halves of letters, and no letter themselves.
  return letters.join('') + String.fromCodePoint(last === 0xd7ff ? 0xe000 : last + 1);
}

/**
 * Where the connector's OAuth library keeps its records: in the directory.
 *
 * The library was written for Cloudflare's KV, and asks for it as `OAUTH_KV`. This is the part of
 * KV that it uses (`get`, `put`, `delete`, `list`), kept in a table of the directory instead
 * (decision S20, docs/spikes/na-18-connector.md). The directory is stored in the EU, which KV
 * cannot promise, and it answers with what was last written: a code that was used, or an approval
 * that was withdrawn, is gone for the very next request. KV may take a minute.
 *
 * A record that has ended is never answered with, and is deleted when the next one is written.
 * Nothing here reads the whole table: a record is found by its key, a listing by the range of keys
 * its prefix spans, and what has ended by the index on `expires_at`. Anybody can register a client,
 * so the table can be made long by a stranger.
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
      // The range of keys the prefix spans, from where the page before ended. Keys are compared by
      // the letters themselves, capitals apart: one member's records are never listed for another.
      const end = afterAll(prefix);
      const found = await directory
        .select()
        .from(records)
        .where(
          and(
            gte(records.key, prefix),
            gt(records.key, cursor),
            end === undefined ? undefined : lt(records.key, end),
            alive(),
          ),
        )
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

/** The first proven connection of each current directory member in this chapter, in milliseconds.
 * The provider keeps seconds. A rotated grant proves the original exchange even after its tokens
 * expire. Its creation dates the original connection conservatively; a later renewal never
 * counts as a new checklist step.
 * The key ranges use the provider's user and grant prefixes and the primary-key index.
 */
export function connectionDates(env: Env, chapterId: string, userId?: string) {
  const now = clock.now().getTime();
  return openDirectory(env).all<{ userId: string; at: number }>(sql`
    SELECT m.user_id AS userId, 1000 * min(CASE WHEN length(g.value ->> '$.previousRefreshTokenId') > 0
      THEN g.value ->> '$.createdAt' ELSE t.value ->> '$.createdAt' END) AS at
    FROM memberships m CROSS JOIN connector_records g
    LEFT JOIN connector_records t
      ON t.key >= 'token:' || m.user_id || ':' || (g.value ->> '$.id') || ':'
      AND t.key < 'token:' || m.user_id || ':' || (g.value ->> '$.id') || ';'
      AND (t.expires_at IS NULL OR t.expires_at > ${now})
    WHERE m.chapter_id = ${chapterId} ${userId === undefined ? sql`` : sql`AND m.user_id = ${userId}`}
      AND g.key >= 'grant:' || m.user_id || ':' AND g.key < 'grant:' || m.user_id || ';'
      AND (g.expires_at IS NULL OR g.expires_at > ${now})
      AND g.value ->> '$.userId' = m.user_id AND g.value ->> '$.metadata.chapterId' = m.chapter_id
    GROUP BY m.user_id HAVING at IS NOT NULL
  `);
}

// Keys include `userId` in the second segment (`<kind>:<userId>:<chapterId>`) so prefix listing
// and the isolation suite scope them to the owning member and chapter.
const revokedKey = (userId: string, chapterId: string) => `revoked:${userId}:${chapterId}`;
const lastUsedKey = (userId: string, chapterId: string) => `last_used:${userId}:${chapterId}`;

/** Timestamp (ms) of the member’s latest disconnect in this chapter, or null if never disconnected. */
export async function revokedAtOf(
  env: Env,
  userId: string,
  chapterId: string,
): Promise<number | null> {
  const raw = await connectorRecords(env).get(revokedKey(userId, chapterId));
  if (typeof raw !== 'string') return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Records an irreversible disconnect watermark for `(userId, chapterId)` and clears `last_used`.
 * Checked on every token validation and refresh-token exchange so an in-flight renewal or partial
 * grant cleanup can never keep a disconnected client alive.
 */
export async function recordRevocation(
  env: Env,
  userId: string,
  chapterId: string,
): Promise<number> {
  const store = connectorRecords(env);
  const previous = await revokedAtOf(env, userId, chapterId);
  const at = Math.max(clock.now().getTime(), previous === null ? 0 : previous + 1);
  await store.put(revokedKey(userId, chapterId), String(at));
  await store.delete(lastUsedKey(userId, chapterId));
  return at;
}

/** ISO timestamp when the member’s Claude connector last answered in this chapter, or null. */
export async function lastUsedAtOf(
  env: Env,
  userId: string,
  chapterId: string,
): Promise<string | null> {
  const raw = await connectorRecords(env).get(lastUsedKey(userId, chapterId));
  return typeof raw === 'string' && raw.length > 0 ? raw : null;
}

/** Records that the member’s Claude connector just served an authenticated request in this chapter. */
export async function recordLastUsed(env: Env, userId: string, chapterId: string): Promise<void> {
  await connectorRecords(env).put(lastUsedKey(userId, chapterId), clock.now().toISOString());
}

export type ConnectorWriteAction = 'claim_task' | 'comment_on_task' | 'submit_task';

/** Lifetime (seconds) of a server-issued write preview handle before it expires. */
export const writePreviewTtlSeconds = 10 * 60;

const writePreviewKey = (userId: string, chapterId: string, tokenHash: string) =>
  `write_preview:${userId}:${chapterId}:${tokenHash}`;

export interface WritePreviewBinding {
  userId: string;
  chapterId: string;
  action: ConnectorWriteAction;
  payloadHash: string;
}

/**
 * Generates a single-use random `confirmToken` for an MCP write preview and stores only its
 * SHA-256 hash in D1 `connector_records` (10-minute TTL) bound to `(userId, chapterId, action,
 * payloadHash)`.
 */
export async function issueWritePreview(env: Env, binding: WritePreviewBinding): Promise<string> {
  const confirmToken = newId();
  const key = writePreviewKey(binding.userId, binding.chapterId, await hashOf(confirmToken));
  const value = JSON.stringify({
    userId: binding.userId,
    chapterId: binding.chapterId,
    action: binding.action,
    payloadHash: binding.payloadHash,
  });
  await connectorRecords(env).put(key, value, { expirationTtl: writePreviewTtlSeconds });
  return confirmToken;
}

/**
 * Atomically verifies and consumes a single-use MCP write preview `confirmToken`. Returns `true`
 * only when the hashed token exists, has not expired, and matches `(userId, chapterId, action,
 * payloadHash)` exactly — deleting the row in the same SQL statement so replay is impossible.
 */
export async function consumeWritePreview(
  env: Env,
  binding: WritePreviewBinding & { confirmToken: string },
): Promise<boolean> {
  const now = clock.now();
  const key = writePreviewKey(
    binding.userId,
    binding.chapterId,
    await hashOf(binding.confirmToken),
  );
  const expectedValue = JSON.stringify({
    userId: binding.userId,
    chapterId: binding.chapterId,
    action: binding.action,
    payloadHash: binding.payloadHash,
  });
  const deleted = await openDirectory(env)
    .delete(records)
    .where(and(eq(records.key, key), eq(records.value, expectedValue), gt(records.expiresAt, now)))
    .returning({ key: records.key })
    .get();
  return deleted !== undefined;
}
