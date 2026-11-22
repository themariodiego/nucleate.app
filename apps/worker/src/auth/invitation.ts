import { openDirectory } from '../directory/directory';
import { invitations, outbox } from '../directory/schema';
import { hashOf, newId } from './session';

/** An invitation works once, within fourteen days of being sent. */
const lifetime = 14 * 24 * 60 * 60_000;

/**
 * What sending an invitation writes, as statements for one batch with whatever the invitation
 * belongs to: the directory's row, with a hash of the token, and the email. The link is the one a
 * sign-in link has, `/sign-in#<token>`, and is opened by the same screen and route.
 *
 * The email is a row of the local app's outbox, token and all, so this runs in the local app
 * alone, like a sign-in link (questions Q48 and Q49): the routes that invite answer nowhere else.
 */
export async function invitationTo(
  env: Env,
  email: string,
  chapterId: string,
  origin: string,
  now: Date,
) {
  const directory = openDirectory(env);
  const token = newId();
  const expiresAt = new Date(now.getTime() + lifetime);
  return [
    directory
      .insert(invitations)
      .values({ tokenHash: await hashOf(token), email, chapterId, expiresAt, createdAt: now }),
    directory
      .insert(outbox)
      .values({ id: newId(), to: email, link: `${origin}/sign-in#${token}`, createdAt: now }),
  ] as const;
}
