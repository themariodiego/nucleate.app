import { signInLinkSchema, signInRequestSchema } from '@nucleate/shared';
import { and, eq, gt, lte } from 'drizzle-orm';
import { Hono } from 'hono';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { loginTokens, outbox, users } from '../directory/schema';
import { reportOf } from '../report';
import { mayHaveEmailWritten, outboxTakes, whereEmailIsKept } from './outbox';
import {
  clientIpOf,
  rateLimitBucket,
  rateLimitRules,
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
 * Makes a sign-in link for the person with this email and puts it in the outbox. For an email the
 * directory does not know, or one the outbox does not take here, nothing is made and nothing is
 * written.
 *
 * Whose email has an invitation: the email of somebody the directory already knows (question
 * Q47). Somebody whose invitation is still unopened comes in by the invitation's own link
 * (invitation.ts), which a lead can send again. The token is in the link's fragment, the part of an
 * address a browser sends to no server, so it is in no request line and no log on its way here.
 * What opens the link is kept as a hash. The link itself, token and all, is in the outbox, which
 * is why this runs only where the outbox is: outbox.ts says where, and for whom.
 */
async function sendLink(env: Env, email: string, origin: string): Promise<void> {
  if (!outboxTakes(env, email)) return;
  const directory = openDirectory(env);
  const invited = await directory.select().from(users).where(eq(users.email, email)).get();
  if (!invited) return;
  const token = newId();
  const now = clock.now().getTime();
  await directory.batch([
    // Links that have run out, and the emails that carried them, go as the next one is written.
    directory.delete(loginTokens).where(lte(loginTokens.expiresAt, new Date(now))),
    directory.delete(outbox).where(lte(outbox.createdAt, new Date(now - linkLifetime))),
    directory.insert(loginTokens).values({
      tokenHash: await hashOf(token),
      userId: invited.id,
      expiresAt: new Date(now + linkLifetime),
      createdAt: new Date(now),
    }),
    directory.insert(outbox).values({
      id: newId(),
      to: email,
      link: `${origin}/sign-in#${token}`,
      createdAt: new Date(now),
    }),
  ]);
}

/**
 * Signing in with a link sent by email. Mounted at `/api/sign-in`.
 *
 * It answers where an email is a row of the outbox: in the local app, where a test reads it, and
 * on the preview, where the demo inbox shows it to a browser that has typed the demo door's code
 * (answer A20). Anywhere else it answers 404 and writes nothing: there is no provider that sends
 * yet and no limit on asking, and a link that nobody can be sent is not kept (questions Q48 and
 * Q49). The web app's sign-in screen says so where it is built for such a place.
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
    const ip = clientIpOf(c.req.raw, c.env);
    const ipVerdict = await takeRateLimit(
      c.env,
      [await rateLimitBucket('sign-in:ip', ip, rateLimitRules.signInIp)],
      now,
    );
    if (!ipVerdict.allowed) return tooManyRequestsResponse(ipVerdict.retryAfterSeconds);
    const emailVerdict = await takeRateLimit(
      c.env,
      [await rateLimitBucket('sign-in:email', asked.data.email, rateLimitRules.signInEmail)],
      now,
    );
    if (!emailVerdict.allowed) return tooManyRequestsResponse(emailVerdict.retryAfterSeconds);
    c.executionCtx.waitUntil(
      sendLink(c.env, asked.data.email, new URL(c.req.url).origin).catch((error: unknown) => {
        console.error(reportOf(error, 'sending a sign-in link'));
      }),
    );
    return c.body(null, 204);
  })
  // Opening a link. One that was opened before, has run out or was never made is answered alike.
  .post('/', async (c) => {
    const ip = clientIpOf(c.req.raw, c.env);
    const verdict = await takeRateLimit(c.env, [
      await rateLimitBucket('sign-in-open:ip', ip, rateLimitRules.signInOpenIp),
    ]);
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
