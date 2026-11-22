import { signInLinkSchema, signInRequestSchema } from '@nucleate/shared';
import { and, eq, gt, lte } from 'drizzle-orm';
import { Hono } from 'hono';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { loginTokens, outbox, users } from '../directory/schema';
import { servedIn } from '../environment';
import { reportOf } from '../report';
import { openInvitation } from './invitation';
import { hashOf, newId, startSession } from './session';

/** A sign-in link works for fifteen minutes from the moment it was asked for. */
const linkLifetime = 15 * 60_000;

/**
 * Makes a sign-in link for the person with this email and puts it in the local app's outbox. For
 * an email the directory does not know, nothing is made and nothing is written.
 *
 * Whose email has an invitation: the email of somebody the directory already knows (question
 * Q47). Somebody whose invitation is still unopened comes in by the invitation's own link
 * (invitation.ts) until story 2.3 lets them ask here. The token is in the link's fragment, the part of an
 * address a browser sends to no server, so it is in no request line and no log on its way here.
 * What opens the link is kept as a hash. The link itself, token and all, is in the outbox, which
 * is why this runs in the local app alone: an outbox holds links that work.
 */
async function sendLink(env: Env, email: string, origin: string): Promise<void> {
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
 * It answers in the local app only, where an email is a row of the outbox that a test reads.
 * Anywhere else, the preview too, it answers 404 and writes nothing: there is no provider that
 * sends yet and no limit on asking, and a link that nobody can be sent is not kept (questions Q48
 * and Q49). The web app's sign-in screen says so where it is built for such a place.
 */
export const signIn = new Hono<{ Bindings: Env }>()
  .use(servedIn('local'))
  // Asking for a link. The answer is the same for every email, and it is given before the
  // directory is asked whose email it is: neither its words nor its time say who is invited.
  .post('/links', async (c) => {
    const asked = signInRequestSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    c.executionCtx.waitUntil(
      sendLink(c.env, asked.data.email, new URL(c.req.url).origin).catch((error: unknown) => {
        console.error(reportOf(error, 'sending a sign-in link'));
      }),
    );
    return c.body(null, 204);
  })
  // Opening a link. One that was opened before, has run out or was never made is answered alike.
  .post('/', async (c) => {
    const sent = signInLinkSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!sent.success) return c.notFound();
    const mine = eq(loginTokens.tokenHash, await hashOf(sent.data.token));
    // Deleted and read in one statement: of two requests with one link, one finds it.
    const [link] = await openDirectory(c.env)
      .delete(loginTokens)
      .where(and(mine, gt(loginTokens.expiresAt, clock.now())))
      .returning();
    // An invitation's link leads here too, and signs in the person it makes a member.
    const userId = link?.userId ?? (await openInvitation(c.env, sent.data.token));
    if (!userId) return c.notFound();
    await startSession(c, userId);
    return c.body(null, 204);
  });
