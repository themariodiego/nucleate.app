import { signInLinkSchema, type InvitationOpened } from '@nucleate/shared';
import { and, eq, gt } from 'drizzle-orm';
import { Hono } from 'hono';
import { storeWithoutMembership } from '../chapter/doors';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { chapters, invitations, memberships, outbox, users } from '../directory/schema';
import { whereEmailIsKept } from './outbox';
import {
  clientIpOf,
  rateLimitBucket,
  rateLimitRules,
  takeRateLimit,
  tooManyRequestsResponse,
} from './rate-limit';
import { hashOf, newId, startSession } from './session';

/** An invitation works once, within fourteen days of being sent. */
const lifetime = 14 * 24 * 60 * 60_000;

/**
 * What sending an invitation writes, as statements for one batch with whatever the invitation
 * belongs to: the directory's row, with a hash of the token and the id the invitation has in its
 * chapter's store, and the email. The link is `/invitation#<token>`: like a sign-in link's, its
 * token is in the part of an address that a browser sends to no server.
 *
 * The email is a row of the outbox, token and all, so this runs only where the outbox is, like a
 * sign-in link (questions Q48 and Q49, answer A20): the routes that invite answer nowhere else,
 * and they ask first whether the outbox takes the address there (outbox.ts).
 */
export async function invitationTo(
  env: Env,
  invited: { email: string; chapterId: string; invitationId: string },
  origin: string,
  now: Date,
) {
  const directory = openDirectory(env);
  const token = newId();
  const expiresAt = new Date(now.getTime() + lifetime);
  const { email } = invited;
  return [
    directory
      .insert(invitations)
      .values({ ...invited, tokenHash: await hashOf(token), expiresAt, createdAt: now }),
    directory
      .insert(outbox)
      .values({ id: newId(), to: email, link: `${origin}/invitation#${token}`, createdAt: now }),
  ] as const;
}

/**
 * Opens an invitation: the person it was sent to becomes a member of the chapter, in the role the
 * chapter invited them to. The answer is who they are in the directory, the chapter, and whether
 * to sign them in. Nothing for an invitation that was opened before, has run out, was cancelled
 * or was never sent.
 *
 * An invitation lies in a mailbox for up to fourteen days, where a sign-in link lasts fifteen
 * minutes. So it signs in only somebody the directory did not know until now, for whom a session
 * opens the chapter that invited and nothing else. Somebody it knows becomes a member here and
 * signs in the usual way, by a link to their email (question Q52).
 *
 * A step that fails leaves a link that still works, because each can be made again: a person the
 * directory does not know yet is written first and alone, so that a second try finds the same
 * id; the chapter's store takes a member it already has; and the invitation goes, with the
 * membership written, in one last step. Of two requests with one link, that step is one's. The
 * second try finds a person the directory knows, so it signs nobody in.
 */
async function openInvitation(env: Env, token: string) {
  const directory = openDirectory(env);
  const now = clock.now();
  const mine = and(eq(invitations.tokenHash, await hashOf(token)), gt(invitations.expiresAt, now));
  const invitation = await directory
    .select({
      email: invitations.email,
      invitationId: invitations.invitationId,
      chapterId: chapters.id,
      slug: chapters.slug,
      name: chapters.name,
    })
    .from(invitations)
    .innerJoin(chapters, eq(chapters.id, invitations.chapterId))
    .where(mine)
    .get();
  if (!invitation) return undefined;
  const { email, invitationId, chapterId, slug, name } = invitation;
  const theirEmail = directory.select().from(users).where(eq(users.email, email));
  const known = await theirEmail.get();
  const unknown = { id: crypto.randomUUID(), email, createdAt: now };
  if (!known) await directory.insert(users).values(unknown).onConflictDoNothing();
  const person = known ?? (await theirEmail.get());
  if (!person) return undefined;
  const theirs = { userId: person.id, email, invitationId };
  const joined = await storeWithoutMembership(env, chapterId).join(theirs, now);
  if (!joined) return undefined;
  const [opened] = await directory.batch([
    directory.delete(invitations).where(mine).returning(),
    directory
      .insert(memberships)
      .values({ userId: person.id, chapterId, createdAt: now })
      .onConflictDoNothing(),
  ]);
  if (opened.length === 0) return undefined;
  return { userId: person.id, chapter: { slug, name }, signedIn: !known };
}

/**
 * Where an invitation's link leads. Mounted at `/api/invitation`. With the route that starts a
 * chapter, this is a way to a chapter's store with no member to check yet, and what bounds it is
 * above: the chapter is the invitation's own, never the request's. It answers where an
 * invitation can be sent, which is where the outbox is (question Q49, answer A20). Opening asks
 * for no code of the demo door: a link works for whoever holds it, as an email's does, and on the
 * preview only a browser that has typed the code can read one.
 */
export const invitation = new Hono<{ Bindings: Env }>()
  .use(whereEmailIsKept)
  .post('/', async (c) => {
    const ip = clientIpOf(c.req.raw, c.env);
    const verdict = await takeRateLimit(c.env, [
      await rateLimitBucket('invitation-open:ip', ip, rateLimitRules.signInOpenIp),
    ]);
    if (!verdict.allowed) return tooManyRequestsResponse(verdict.retryAfterSeconds);
    const sent = signInLinkSchema.safeParse(await c.req.json().catch(() => undefined));
    const opened = sent.success && (await openInvitation(c.env, sent.data.token));
    if (!opened) return c.notFound();
    const { userId, ...said } = opened;
    if (said.signedIn) await startSession(c, userId);
    return c.json<InvitationOpened>(said);
  });
