import type { DemoInbox } from '@nucleate/shared';
import { desc, gt, sql } from 'drizzle-orm';
import { openDirectory } from '../directory/directory';
import { outbox } from '../directory/schema';
import { demoDomain } from './demo-data';

/**
 * Whether an address is of the demo data's own kind: on the reserved domain its people have. No
 * mailbox can be at such an address, so it is nobody's real one, whatever stands before the `@`.
 */
const isDemoAddress = (email: string) => email.endsWith(`@${demoDomain}`);

/**
 * Whether an email to this address is written to the outbox here. In the local app any is: nothing
 * leaves the machine, and its tests invite whom they like. Anywhere else, which is the preview,
 * the outbox is the demo inbox and takes demo addresses only (answer A20): somebody's own address
 * is answered like any other and kept nowhere.
 */
export const inboxTakes = (env: Env, email: string) =>
  env.ENVIRONMENT === 'local' || isDemoAddress(email);

/**
 * The demo inbox: the emails written since `since` to demo addresses, newest first. An email to
 * any other address, which only the local app's outbox can hold, is listed to nobody. A link is
 * handed out as the address inside the app that it leads to, so it can lead a browser nowhere else.
 */
export async function readInbox(env: Env, since: Date): Promise<DemoInbox> {
  const emails = await openDirectory(env)
    .select()
    .from(outbox)
    .where(gt(outbox.createdAt, since))
    // Of two written in the same millisecond, the later first.
    .orderBy(desc(outbox.createdAt), desc(sql`rowid`));
  return emails
    .filter(({ to }) => isDemoAddress(to))
    .map(({ to, link, createdAt, message, id }) => {
      if (message) return { ...message, to, link, id, sentAt: createdAt.toISOString() };
      const { pathname, hash } = new URL(link);
      return {
        to,
        kind: pathname === '/invitation' ? 'invitation' : 'sign-in',
        link: pathname + hash,
        sentAt: createdAt.toISOString(),
      };
    });
}
