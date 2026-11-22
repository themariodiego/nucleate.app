import { signInLinkSchema, signInRequestSchema } from '@nucleate/shared';
import { and, eq, gt, lte } from 'drizzle-orm';
import { Hono } from 'hono';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { loginTokens, outbox, users } from '../directory/schema';
import { servedIn } from '../environment';
import { reportOf } from '../report';
import { hashOf, newId, startSession } from './session';

/** A sign-in link works for fifteen minutes from the moment it was asked for. */
const linkLifetime = 15 * 60_000;

/**
 * Makes a sign-in link for the person with this email and puts it in the outbox. For an email
 * the directory does not know, nothing is made and nothing is written.
 *
 * Whose email has an invitation: until invitations exist (story 2.3) it is the email of somebody
 * the directory already knows (question Q47). The token is in the link's fragment, the part of an
 * address a browser sends to no server, so it is in no request line and no log on its way here.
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
 * It answers in the local app and the preview, where an email goes to the outbox and none leaves
 * the machine. Anywhere else it answers 404 until there is a provider that sends, and a limit on
 * asking (Epic 12, question Q48).
 */
export const signIn = new Hono<{ Bindings: Env }>()
  .use(servedIn('local', 'preview'))
  // Asking for a link. The answer is the same for every email, and it is given before the
  // directory is asked whose email it is: neither its words nor its time say who is invited.
  .post('/links', async (c) => {
    const asked = signInRequestSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    const address = new URL(c.req.url);
    // Only the local app is reached without TLS. Anywhere else a link is never a plain one.
    if (c.env.ENVIRONMENT !== 'local') address.protocol = 'https:';
    c.executionCtx.waitUntil(
      sendLink(c.env, asked.data.email, address.origin).catch((error: unknown) => {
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
    if (!link) return c.notFound();
    await startSession(c, link.userId);
    return c.body(null, 204);
  });
