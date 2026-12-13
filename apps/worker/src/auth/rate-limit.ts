import { lte, sql } from 'drizzle-orm';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { rateLimits } from '../directory/schema';
import { hashOf } from './session';

export interface RateLimitRule {
  readonly limit: number;
  readonly windowSeconds: number;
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
): Promise<{ bucket: string; limit: number; windowSeconds: number }> {
  return {
    bucket: `${scope}:${await hashOf(identifier)}`,
    limit: rule.limit,
    windowSeconds: rule.windowSeconds,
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
 * Atomically increments one or more fixed-window rate-limit buckets in the directory database.
 * Expired buckets are cleared in the same batch so stale counters never accumulate.
 */
export async function takeRateLimit(
  env: Env,
  entries: readonly { bucket: string; limit: number; windowSeconds: number }[],
  now: Date = clock.now(),
): Promise<RateLimitVerdict> {
  if (entries.length === 0) return { allowed: true };
  const directory = openDirectory(env);
  const nowMs = now.getTime();
  const upserts = entries.map(({ bucket, windowSeconds }) => {
    const nextResetMs = nowMs + windowSeconds * 1000;
    const nextReset = new Date(nextResetMs);
    return directory
      .insert(rateLimits)
      .values({ bucket, count: 1, resetAt: nextReset })
      .onConflictDoUpdate({
        target: rateLimits.bucket,
        set: {
          count: sql`CASE WHEN ${rateLimits.resetAt} <= ${nowMs} THEN 1 ELSE ${rateLimits.count} + 1 END`,
          resetAt: sql`CASE WHEN ${rateLimits.resetAt} <= ${nowMs} THEN ${nextResetMs} ELSE ${rateLimits.resetAt} END`,
        },
      })
      .returning({ count: rateLimits.count, resetAt: rateLimits.resetAt });
  });
  const [, ...rows] = await directory.batch([
    directory.delete(rateLimits).where(lte(rateLimits.resetAt, now)),
    ...upserts,
  ]);
  let retryAfterSeconds = 0;
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const row = (rows[index] as { count: number; resetAt: Date }[] | undefined)?.[0];
    if (!entry || !row) continue;
    if (row.count > entry.limit) {
      const wait = Math.max(1, Math.ceil((row.resetAt.getTime() - nowMs) / 1000));
      if (wait > retryAfterSeconds) retryAfterSeconds = wait;
    }
  }
  return retryAfterSeconds > 0 ? { allowed: false, retryAfterSeconds } : { allowed: true };
}

/**
 * Checks invitation rate limits: per acting member first, then per chapter, so one lead exceeding
 * their personal hourly cap cannot drain the chapter's shared hourly quota for other leads.
 */
export async function checkInviteRateLimit(
  env: Env,
  chapterId: string,
  userId: string,
  now: Date = clock.now(),
): Promise<RateLimitVerdict> {
  const memberVerdict = await takeRateLimit(
    env,
    [await rateLimitBucket('invite:member', `${chapterId}:${userId}`, rateLimitRules.inviteMember)],
    now,
  );
  if (!memberVerdict.allowed) return memberVerdict;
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
