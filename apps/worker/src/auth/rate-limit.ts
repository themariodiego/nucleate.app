import { inArray, lte, sql } from 'drizzle-orm';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { rateLimits } from '../directory/schema';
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
  inviteRecipientsLead: { limit: 100, windowSeconds: 60 * 60 },
  inviteRecipientsChapter: { limit: 200, windowSeconds: 60 * 60 },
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
 * database. Supports weighted increments (`weight = 1` by default): when `count + weight > limit`
 * on an active window, the bucket is left unmodified (atomic check-before-increment) and the
 * verdict returns `429`-ready `retryAfterSeconds`. Expired buckets are purged in the same batch.
 */
export async function takeRateLimit(
  env: Env,
  entries: readonly RateLimitEntry[],
  now: Date = clock.now(),
): Promise<RateLimitVerdict> {
  if (entries.length === 0) return { allowed: true };
  const normalized = entries.map((entry) => ({
    ...entry,
    weight: Math.max(1, Math.trunc(entry.weight ?? 1)),
  }));
  // A single request heavier than the entire bucket limit can never fit in any window.
  let impossibleWait = 0;
  for (const entry of normalized) {
    if (entry.weight > entry.limit && entry.windowSeconds > impossibleWait) {
      impossibleWait = entry.windowSeconds;
    }
  }
  if (impossibleWait > 0) return { allowed: false, retryAfterSeconds: impossibleWait };

  const directory = openDirectory(env);
  const nowMs = now.getTime();
  const upserts = normalized.map(({ bucket, limit, windowSeconds, weight }) => {
    const nextResetMs = nowMs + windowSeconds * 1000;
    const nextReset = new Date(nextResetMs);
    return directory
      .insert(rateLimits)
      .values({ bucket, count: weight, resetAt: nextReset })
      .onConflictDoUpdate({
        target: rateLimits.bucket,
        set: {
          count: sql`CASE WHEN ${rateLimits.resetAt} <= ${nowMs} THEN ${weight} ELSE ${rateLimits.count} + ${weight} END`,
          resetAt: sql`CASE WHEN ${rateLimits.resetAt} <= ${nowMs} THEN ${nextResetMs} ELSE ${rateLimits.resetAt} END`,
        },
        setWhere: sql`${rateLimits.resetAt} <= ${nowMs} OR ${rateLimits.count} + ${weight} <= ${limit}`,
      })
      .returning({ count: rateLimits.count, resetAt: rateLimits.resetAt });
  });
  const buckets = normalized.map(({ bucket }) => bucket);
  const batchResult = await directory.batch([
    directory.delete(rateLimits).where(lte(rateLimits.resetAt, now)),
    ...upserts,
    directory
      .select({ bucket: rateLimits.bucket, resetAt: rateLimits.resetAt })
      .from(rateLimits)
      .where(inArray(rateLimits.bucket, buckets)),
  ]);
  const currentRows = batchResult.at(-1) as { bucket: string; resetAt: Date }[] | undefined;
  const resetByBucket = new Map((currentRows ?? []).map((row) => [row.bucket, row.resetAt]));

  let retryAfterSeconds = 0;
  for (let index = 0; index < normalized.length; index += 1) {
    const entry = normalized[index];
    const updated = (batchResult[index + 1] as { count: number; resetAt: Date }[] | undefined)?.[0];
    if (!entry || updated) continue;
    const resetAt = resetByBucket.get(entry.bucket);
    const wait = resetAt
      ? Math.max(1, Math.ceil((resetAt.getTime() - nowMs) / 1000))
      : entry.windowSeconds;
    if (wait > retryAfterSeconds) retryAfterSeconds = wait;
  }
  return retryAfterSeconds > 0 ? { allowed: false, retryAfterSeconds } : { allowed: true };
}

/**
 * Checks invitation rate limits: per acting lead first (recipient-weighted quota, then request
 * count), then per chapter (recipient-weighted quota, then request count), so one lead exceeding
 * their personal hourly cap cannot drain the chapter's shared hourly quota for other leads, and
 * oversized batches cannot bypass hourly caps via max-size requests.
 */
export async function checkInviteRateLimit(
  env: Env,
  chapterId: string,
  userId: string,
  now: Date = clock.now(),
  recipientCount = 1,
): Promise<RateLimitVerdict> {
  const weight = Math.max(1, Math.trunc(recipientCount));
  const leadKey = `${chapterId}:${userId}`;
  const leadRecipients = await takeRateLimit(
    env,
    [
      await rateLimitBucket(
        'invite:recipients:lead',
        leadKey,
        rateLimitRules.inviteRecipientsLead,
        weight,
      ),
    ],
    now,
  );
  if (!leadRecipients.allowed) return leadRecipients;

  const memberVerdict = await takeRateLimit(
    env,
    [await rateLimitBucket('invite:member', leadKey, rateLimitRules.inviteMember)],
    now,
  );
  if (!memberVerdict.allowed) return memberVerdict;

  const chapterRecipients = await takeRateLimit(
    env,
    [
      await rateLimitBucket(
        'invite:recipients:chapter',
        chapterId,
        rateLimitRules.inviteRecipientsChapter,
        weight,
      ),
    ],
    now,
  );
  if (!chapterRecipients.allowed) return chapterRecipients;

  return takeRateLimit(
    env,
    [await rateLimitBucket('invite:chapter', chapterId, rateLimitRules.inviteChapter)],
    now,
  );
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
