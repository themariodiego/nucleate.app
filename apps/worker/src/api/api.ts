import type { Me, Session } from '@nucleate/shared';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { endSession, signedIn } from '../auth/session';
import { chapterStore } from '../chapter/chapter-store';
import { openDirectory } from '../directory/directory';
import { chapters, memberships } from '../directory/schema';

/** The chapters a user is a member of, from the directory. */
function chaptersOf(env: Env, userId: string) {
  return openDirectory(env)
    .select({ id: chapters.id, slug: chapters.slug, name: chapters.name })
    .from(chapters)
    .innerJoin(memberships, eq(memberships.chapterId, chapters.id))
    .where(eq(memberships.userId, userId))
    .orderBy(chapters.name);
}

interface InChapter {
  Bindings: Env;
  Variables: { userId: string; chapter: Awaited<ReturnType<typeof chaptersOf>>[number] };
}

/**
 * Every route under `/api/c/:chapter` passes through here, after `signedIn`. The chapter is looked
 * for among the person's own chapters and nowhere else. So a chapter they are not in and a chapter
 * that does not exist get the same 404, and a handler is only ever handed a chapter that the
 * directory has confirmed for this person: the one id it may open a store with.
 */
const inChapter = createMiddleware<InChapter>(async (c, next) => {
  const mine = await chaptersOf(c.env, c.var.userId);
  const chapter = mine.find(({ slug }) => slug === c.req.param('chapter'));
  if (!chapter) return c.notFound();
  c.set('chapter', chapter);
  await next();
});

const chapter = new Hono<InChapter>().use(signedIn, inChapter).get('/me', async (c) => {
  const { id, slug, name } = c.var.chapter;
  const member = await chapterStore(c.env, id).memberOf(c.var.userId);
  if (!member) return c.notFound();
  return c.json<Me>({ chapter: { slug, name }, member });
});

/** What a browser asks the app. Mounted at `/api`. */
export const api = new Hono<{ Bindings: Env }>()
  .get('/session', signedIn, async (c) => {
    const mine = await chaptersOf(c.env, c.var.userId);
    return c.json<Session>({ chapters: mine.map(({ slug, name }) => ({ slug, name })) });
  })
  .delete('/session', async (c) => {
    await endSession(c);
    return c.body(null, 204);
  })
  .route('/c/:chapter', chapter);
