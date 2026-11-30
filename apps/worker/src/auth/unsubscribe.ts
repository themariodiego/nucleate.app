import { signInLinkSchema } from '@nucleate/shared';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { openDirectory } from '../directory/directory';
import { chaptersOf } from '../directory/memberships';
import { mailReceipts } from '../directory/schema';
import { hashOf } from './session';
import { whereEmailIsKept } from './outbox';
import { applyPendingMailStops } from './mail-stops';
import { requestMailPreference } from '../directory/mail-preference-intents';

// Only the link's unguessable fragment grants this single change. A cookie or supplied chapter,
// recipient and kind grant nothing. The ordinary membership check still selects the store.
export const unsubscribe = new Hono<{ Bindings: Env }>().post('/', whereEmailIsKept, async (c) => {
  const sent = signInLinkSchema.safeParse(await c.req.json().catch(() => undefined));
  if (!sent.success) return c.notFound();
  const receipt = await openDirectory(c.env)
    .select()
    .from(mailReceipts)
    .where(eq(mailReceipts.stopHash, await hashOf(sent.data.token)))
    .get();
  if (!receipt) return c.notFound();
  // Accept the scoped choice durably before looking for active membership. A paused recipient
  // cannot open a chapter, but their stop must still be applied before mail resumes.
  await requestMailPreference(c.env, receipt.chapterId, receipt.userId, receipt.kind, false);
  const chapter = (await chaptersOf(c.env, receipt.userId)).find(
    ({ id }) => id === receipt.chapterId,
  );
  if (chapter) {
    await applyPendingMailStops(c.env, chapter, receipt.userId);
    c.header('X-Chapter-Slug', chapter.slug);
  }
  return c.body(null, 204);
});
