import { clock } from '../clock';
import { hashOf } from './session';

export interface RateLimitRule {
  readonly limit: number;
  readonly windowSeconds: number;
}

export interface RateLimitEntry {
  readonly bucket: string;
  readonly limit: number;
  readonly windowSeconds: number;
  readonly weight?: number;
}

/**
 * Fixed-window rate limits for sign-in links, invitations and the Claude connector (story 12.8).
 * Sized to stop abuse while staying well clear of ordinary volunteer use and automated suites.
 */
export const rateLimitRules = {
  signInEmail: { limit: 10, windowSeconds: 15 * 60 },
  signInIp: { limit: 60, windowSeconds: 15 * 60 },
  signInOpenIp: { limit: 60, windowSeconds: 15 * 60 },
  inviteMember: { limit: 20, windowSeconds: 60 * 60 },
  inviteChapter: { limit: 30, windowSeconds: 60 * 60 },
  inviteRecipientsLead: { limit: 200, windowSeconds: 60 * 60 },
  inviteRecipientsChapter: { limit: 300, windowSeconds: 60 * 60 },
  connectorRegisterIp: { limit: 40, windowSeconds: 15 * 60 },
  connectorTokenIp: { limit: 60, windowSeconds: 60 },
  connectorConsentMember: { limit: 30, windowSeconds: 15 * 60 },
  connectorMcpIp: { limit: 120, windowSeconds: 60 },
  connectorMcpMember: { limit: 60, windowSeconds: 60 },
} as const satisfies Record<string, RateLimitRule>;

export type RateLimitVerdict =
  { readonly allowed: true } | { readonly allowed: false; readonly retryAfterSeconds: number };

const loopbackIps = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const localLoopbackIdentifiers = new Set([...loopbackIps, 'unknown']);

/**
 * Reads the caller's IP address from Cloudflare's edge header. Falls back to `X-Forwarded-For`
 * only in the local environment (when absent or loopback, as workerd's dev server injects
 * loopback `CF-Connecting-IP`) so local tests can isolate IP buckets without enabling header
 * spoofing on preview or production.
 */
export function clientIpOf(request: Request, env: Env): string {
  const edge = request.headers.get('CF-Connecting-IP')?.trim();
  if (edge && !(env.ENVIRONMENT === 'local' && loopbackIps.has(edge))) return edge;
  if (env.ENVIRONMENT === 'local') {
    const forwarded = request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim();
    if (forwarded) return forwarded;
  }
  return edge && edge.length > 0 ? edge : 'unknown';
}

/** Builds a non-PII bucket key by hashing the identifier with SHA-256. */
export async function rateLimitBucket(
  scope: string,
  identifier: string,
  rule: RateLimitRule,
  weight = 1,
): Promise<{ bucket: string; limit: number; windowSeconds: number; weight: number }> {
  return {
    bucket: `${scope}:${await hashOf(identifier)}`,
    limit: rule.limit,
    windowSeconds: rule.windowSeconds,
    weight,
  };
}

/**
 * Checks a per-IP rate-limit bucket. On `preview` and `production`, every request is enforced
 * strictly against Cloudflare's edge IP. In `local`, unforwarded loopback requests (`127.0.0.1`,
 * `::1`, `unknown`) bypass IP-keyed buckets so large localhost E2E suites do not exhaust shared
 * IP windows, while email/member/chapter buckets and any explicit non-loopback `X-Forwarded-For`
 * or `CF-Connecting-IP` remain strictly enforced.
 */
export async function takeIpRateLimit(
  request: Request,
  env: Env,
  scope: string,
  rule: RateLimitRule,
  now: Date = clock.now(),
): Promise<RateLimitVerdict> {
  const ip = clientIpOf(request, env);
  if (env.ENVIRONMENT === 'local' && localLoopbackIdentifiers.has(ip.toLowerCase())) {
    return { allowed: true };
  }
  return takeRateLimit(env, [await rateLimitBucket(scope, ip, rule)], now);
}

/**
 * Atomically checks and increments one or more fixed-window rate-limit buckets in the directory
 * database in a single all-or-nothing batch. Supports weighted increments (`weight = 1` by
 * default): if ANY entry would exceed its limit (`count + weight > limit`) on an active window,
 * NONE of the entries are modified and the verdict returns `429`-ready `retryAfterSeconds`.
 * Non-finite weights fail closed. Expired buckets are purged in the same batch.
 */
export async function takeRateLimit(
  env: Env,
  entries: readonly RateLimitEntry[],
  now: Date = clock.now(),
): Promise<RateLimitVerdict> {
  if (entries.length === 0) return { allowed: true };
  const normalized = entries.map((entry) => {
    const rawWeight = entry.weight ?? 1;
    const weight = Number.isFinite(rawWeight)
      ? Math.max(1, Math.trunc(rawWeight))
      : entry.limit + 1;
    return { ...entry, weight };
  });
  // A single request heavier than the entire bucket limit (or with non-finite weight) can never fit.
  let impossibleWait = 0;
  for (const entry of normalized) {
    if (entry.weight > entry.limit && entry.windowSeconds > impossibleWait) {
      impossibleWait = entry.windowSeconds;
    }
  }
  if (impossibleWait > 0) return { allowed: false, retryAfterSeconds: impossibleWait };

  const nowMs = now.getTime();
  const valueTuples = normalized.map(() => '(?, ?, ?, ?)').join(', ');
  const upsertParams: (string | number)[] = [];
  for (const { bucket, weight, limit, windowSeconds } of normalized) {
    upsertParams.push(bucket, weight, limit, nowMs + windowSeconds * 1000);
  }
  upsertParams.push(nowMs, nowMs, nowMs);

  const buckets = normalized.map(({ bucket }) => bucket);
  const bucketPlaceholders = buckets.map(() => '?').join(', ');

  // D1 executes batch() inside one SQLite transaction. Because the INSERT's SELECT references
  // `rate_limits`, SQLite materializes the SELECT before applying any writes: if ANY bucket in
  // `asked` would overflow, `NOT EXISTS` yields 0 rows and NO bucket is incremented.
  const [, upsertResult, currentResult] = await env.DIRECTORY.batch([
    env.DIRECTORY.prepare('DELETE FROM rate_limits WHERE reset_at <= ?').bind(nowMs),
    env.DIRECTORY.prepare(
      `WITH asked(bucket, weight, lim, next_reset) AS (VALUES ${valueTuples})
       INSERT INTO rate_limits (bucket, count, reset_at)
       SELECT a.bucket, a.weight, a.next_reset
       FROM asked a
       WHERE NOT EXISTS (
         SELECT 1
         FROM asked chk
         JOIN rate_limits cur ON cur.bucket = chk.bucket
         WHERE cur.reset_at > ? AND cur.count + chk.weight > chk.lim
       )
       ON CONFLICT (bucket) DO UPDATE SET
         count = CASE WHEN rate_limits.reset_at <= ? THEN excluded.count ELSE rate_limits.count + excluded.count END,
         reset_at = CASE WHEN rate_limits.reset_at <= ? THEN excluded.reset_at ELSE rate_limits.reset_at END
       RETURNING bucket, count, reset_at`,
    ).bind(...upsertParams),
    env.DIRECTORY.prepare(
      `SELECT bucket, count, reset_at FROM rate_limits WHERE bucket IN (${bucketPlaceholders})`,
    ).bind(...buckets),
  ]);

  const written = (upsertResult?.results ?? []) as { bucket: string }[];
  if (written.length === normalized.length) return { allowed: true };

  const existing = (currentResult?.results ?? []) as {
    bucket: string;
    count: number;
    reset_at: number;
  }[];
  const byBucket = new Map(existing.map((row) => [row.bucket, row]));
  let retryAfterSeconds = 0;
  for (const entry of normalized) {
    const row = byBucket.get(entry.bucket);
    if (!row || row.count + entry.weight <= entry.limit) continue;
    const wait = Math.max(1, Math.ceil((row.reset_at - nowMs) / 1000));
    if (wait > retryAfterSeconds) retryAfterSeconds = wait;
  }
  if (retryAfterSeconds === 0) {
    retryAfterSeconds = Math.max(...normalized.map((entry) => entry.windowSeconds));
  }
  return { allowed: false, retryAfterSeconds };
}

/**
 * Checks all four invitation rate-limit buckets atomically in one transaction: acting lead
 * recipient & request quotas plus chapter recipient & request quotas. Because `takeRateLimit` is
 * all-or-nothing across all four buckets, hitting any cap (personal or chapter) never burns
 * quota in any other bucket.
 */
export async function checkInviteRateLimit(
  env: Env,
  chapterId: string,
  userId: string,
  now: Date = clock.now(),
  recipientCount = 1,
): Promise<RateLimitVerdict> {
  const weight = Number.isFinite(recipientCount)
    ? Math.max(1, Math.trunc(recipientCount))
    : rateLimitRules.inviteRecipientsLead.limit + 1;
  const leadKey = `${chapterId}:${userId}`;
  const buckets = await Promise.all([
    rateLimitBucket('invite:recipients:lead', leadKey, rateLimitRules.inviteRecipientsLead, weight),
    rateLimitBucket('invite:member', leadKey, rateLimitRules.inviteMember),
    rateLimitBucket(
      'invite:recipients:chapter',
      chapterId,
      rateLimitRules.inviteRecipientsChapter,
      weight,
    ),
    rateLimitBucket('invite:chapter', chapterId, rateLimitRules.inviteChapter),
  ]);
  return takeRateLimit(env, buckets, now);
}

/** Builds a 429 JSON refusal with `Retry-After` for standard app API routes. */
export function tooManyRequestsResponse(retryAfterSeconds: number): Response {
  return new Response(JSON.stringify({ refused: 'tooManyRequests', retryAfterSeconds }), {
    status: 429,
    headers: {
      'Content-Type': 'application/json; charset=UTF-8',
      'Retry-After': String(retryAfterSeconds),
    },
  });
}

/** Builds a 429 OAuth 2.0 error response with `Retry-After` for `/oauth/*` endpoints. */
export function oauthTooManyRequestsResponse(retryAfterSeconds: number): Response {
  return new Response(
    JSON.stringify({
      error: 'too_many_requests',
      error_description: 'Too many requests. Try again shortly.',
    }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'Retry-After': String(retryAfterSeconds),
      },
    },
  );
}

/** Builds a 429 JSON-RPC error response with `Retry-After` for `/mcp`. */
export function mcpTooManyRequestsResponse(retryAfterSeconds: number): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32029, message: 'Too many requests. Try again shortly.' },
    }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        'Retry-After': String(retryAfterSeconds),
      },
    },
  );
}
