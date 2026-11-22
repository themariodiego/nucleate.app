import { and, eq, gt } from 'drizzle-orm';
import { chapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { invitations, memberships, outbox, users } from '../directory/schema';
import { hashOf, newId } from './session';

/** An invitation works once, within fourteen days of being sent. */
const lifetime = 14 * 24 * 60 * 60_000;

/**
 * What sending an invitation writes, as statements for one batch with whatever the invitation
 * belongs to: the directory's row, with a hash of the token and the id the invitation has in its
 * chapter's store, and the email. The link is the one a
 * sign-in link has, `/sign-in#<token>`, and is opened by the same screen and route.
 *
 * The email is a row of the local app's outbox, token and all, so this runs in the local app
 * alone, like a sign-in link (questions Q48 and Q49): the routes that invite answer nowhere else.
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
      .values({ id: newId(), to: email, link: `${origin}/sign-in#${token}`, createdAt: now }),
  ] as const;
}

/**
 * Opens an invitation: the person it was sent to becomes a member of the chapter, in the role the
 * chapter invited them to, and the answer is who they are in the directory. Nothing for an
 * invitation that was opened before, has run out or was never sent.
 *
 * A step that fails leaves a link that still works, because each can be made again: a person the
 * directory does not know yet is written first and alone, so that a second try finds the same
 * id; the chapter's store takes a member it already has; and the invitation goes, with the
 * membership written, in one last step. Of two requests with one link, that step is one's.
 */
export async function openInvitation(env: Env, token: string): Promise<string | undefined> {
  const directory = openDirectory(env);
  const now = clock.now();
  const mine = and(eq(invitations.tokenHash, await hashOf(token)), gt(invitations.expiresAt, now));
  const invitation = await directory.select().from(invitations).where(mine).get();
  if (!invitation) return undefined;
  const { email, chapterId } = invitation;
  const unknown = { id: crypto.randomUUID(), email, createdAt: now };
  await directory.insert(users).values(unknown).onConflictDoNothing();
  const person = await directory.select().from(users).where(eq(users.email, email)).get();
  if (!person) return undefined;
  const joined = await chapterStore(env, chapterId).join({ userId: person.id, email }, now);
  if (!joined) return undefined;
  const [opened] = await directory.batch([
    directory.delete(invitations).where(mine).returning(),
    directory
      .insert(memberships)
      .values({ userId: person.id, chapterId, createdAt: now })
      .onConflictDoNothing(),
  ]);
  return opened.length > 0 ? person.id : undefined;
}
