import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import { openDirectory } from '../directory/directory';
import { chaptersOf } from '../directory/memberships';
import { mailReceipts } from '../directory/schema';
import { hashOf } from './session';
import { whereEmailIsKept } from './outbox';

// Only the link's unguessable fragment grants this single change. A cookie or supplied chapter,
// recipient and kind grant nothing. The ordinary membership check still selects the store.
export const unsubscribe = new Hono<{ Bindings: Env }>().post('/', whereEmailIsKept, async (c) => {
  const body: unknown = await c.req.json().catch(() => null);
  if (
    !body ||
    typeof body !== 'object' ||
    !('token' in body) ||
    typeof body.token !== 'string' ||
    !/^[0-9a-f]{64}$/.test(body.token)
  )
    return c.notFound();
  const receipt = await openDirectory(c.env)
    .select()
    .from(mailReceipts)
    .where(eq(mailReceipts.stopHash, await hashOf(body.token)))
    .get();
  if (!receipt) return c.notFound();
  const chapter = (await chaptersOf(c.env, receipt.userId)).find(
    ({ id }) => id === receipt.chapterId,
  );
  if (chapter) {
    await chapterStore(c.env, chapter).changeMailPreference(receipt.userId, receipt.kind, false);
    c.header('X-Chapter-Slug', chapter.slug);
  }
  return c.body(null, 204);
});
