import { signInLinkSchema, signInRequestSchema } from '@nucleate/shared';
import { and, eq, gt, lte } from 'drizzle-orm';
import { Hono } from 'hono';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { loginTokens, outbox, users } from '../directory/schema';
import {
  deliverEmail,
  mailModeOf,
  outboxInsertFor,
  publicOriginOf,
  reportMailFailure,
} from '../mail/deliver';
import { reportOf } from '../report';
import { mailTakes, mayHaveEmailWritten, whereEmailIsKept } from './outbox';
import {
  rateLimitBucket,
  rateLimitRules,
  takeIpRateLimit,
  takeRateLimit,
  tooManyRequestsResponse,
} from './rate-limit';
import { hashOf, newId, startSession } from './session';

/**
 * A sign-in link works for fifteen minutes from the moment it was asked for, and its email stays
 * in the outbox, and is listed in the demo inbox, as long.
 */
export const linkLifetime = 15 * 60_000;

/**
 * Makes a sign-in link for the person with this email and delivers it through the environment's
 * email channel (outbox in local/preview; Resend in production). For an email the directory does
 * not know, or one the channel does not take here, nothing is made and nothing is written.
 */
async function sendLink(env: Env, email: string, origin: string): Promise<void> {
  if (!mailTakes(env, email)) return;
  const mode = mailModeOf(env);
  if (mode === 'disabled') return;
  const directory = openDirectory(env);
  const invited = await directory.select().from(users).where(eq(users.email, email)).get();
  if (!invited) return;
  const token = newId();
  const now = clock.now().getTime();
  const createdAt = new Date(now);
  const outbound = {
    kind: 'sign-in' as const,
    id: newId(),
    to: email,
    link: `${origin}/sign-in#${token}`,
    createdAt,
  };
  const tokenRow = {
    tokenHash: await hashOf(token),
    userId: invited.id,
    expiresAt: new Date(now + linkLifetime),
    createdAt,
  };
  if (mode === 'outbox') {
    await directory.batch([
      // Links that have run out, and the emails that carried them, go as the next one is written.
      directory.delete(loginTokens).where(lte(loginTokens.expiresAt, createdAt)),
      directory.delete(outbox).where(lte(outbox.createdAt, new Date(now - linkLifetime))),
      directory.insert(loginTokens).values(tokenRow),
      outboxInsertFor(env, outbound),
    ]);
    return;
  }
  await directory.batch([
    directory.delete(loginTokens).where(lte(loginTokens.expiresAt, createdAt)),
    directory.insert(loginTokens).values(tokenRow),
  ]);
  const outcome = await deliverEmail(env, outbound);
  if (!outcome.ok) console.error(reportMailFailure('sign-in', outcome));
}

/**
 * Signing in with a link sent by email. Mounted at `/api/sign-in`.
 *
 * It answers in the local app and on the preview (via the D1 outbox / demo inbox), and in
 * production when Resend and an HTTPS `APP_ORIGIN` are configured. Anywhere else it answers 404
 * and writes nothing.
 */
export const signIn = new Hono<{ Bindings: Env }>()
  .use(whereEmailIsKept)
  // Asking for a link, which on the preview needs the door's code too. The answer is the same for
  // every email, and it is given before the directory is asked whose email it is: neither its
  // words nor its time say who is invited.
  .post('/links', mayHaveEmailWritten, async (c) => {
    const asked = signInRequestSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    // Rate-limit by client IP hash first, then normalized email hash, both before checking whether
    // the email exists. Checking IP first stops an already-limited IP from draining a victim's quota.
    const now = clock.now();
    const ipVerdict = await takeIpRateLimit(
      c.req.raw,
      c.env,
      'sign-in:ip',
      rateLimitRules.signInIp,
      now,
    );
    if (!ipVerdict.allowed) return tooManyRequestsResponse(ipVerdict.retryAfterSeconds);
    const emailVerdict = await takeRateLimit(
      c.env,
      [await rateLimitBucket('sign-in:email', asked.data.email, rateLimitRules.signInEmail)],
      now,
    );
    if (!emailVerdict.allowed) return tooManyRequestsResponse(emailVerdict.retryAfterSeconds);
    const origin = publicOriginOf(c.env, c.req.url);
    c.executionCtx.waitUntil(
      sendLink(c.env, asked.data.email, origin).catch((error: unknown) => {
        console.error(reportOf(error, 'sending a sign-in link'));
      }),
    );
    return c.body(null, 204);
  })
  // Opening a link. One that was opened before, has run out or was never made is answered alike.
  .post('/', async (c) => {
    const verdict = await takeIpRateLimit(
      c.req.raw,
      c.env,
      'sign-in-open:ip',
      rateLimitRules.signInOpenIp,
    );
    if (!verdict.allowed) return tooManyRequestsResponse(verdict.retryAfterSeconds);
    const sent = signInLinkSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!sent.success) return c.notFound();
    const mine = eq(loginTokens.tokenHash, await hashOf(sent.data.token));
    // Deleted and read in one statement: of two requests with one link, one finds it.
    const [link] = await openDirectory(c.env)
      .delete(loginTokens)
      .where(and(mine, gt(loginTokens.expiresAt, clock.now())))
      .returning();
    if (!link) return c.notFound();
    await startSession(c, link.userId);
    return c.body(null, 204);
  });
