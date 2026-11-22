import type { ChapterContents, Me, Session } from '@nucleate/shared';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { endSession, signedIn } from '../auth/session';
import { invitation } from '../auth/invitation';
import { signIn } from '../auth/sign-in';
import { chapterStore } from '../chapter/chapter-store';
import { consent } from '../connector/consent';
import { chaptersOf, type OwnChapter } from '../directory/memberships';
import { invitations } from './invitations';

/** What a route under `/api/c/:chapter` is handed: who is signed in, and the chapter, confirmed as theirs. */
export interface InChapter {
  Bindings: Env;
  Variables: { userId: string; chapter: OwnChapter };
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

const chapter = new Hono<InChapter>()
  .use(signedIn, inChapter)
  .get('/me', async (c) => {
    const { id, slug, name } = c.var.chapter;
    const member = await chapterStore(c.env, id).memberOf(c.var.userId);
    if (!member) return c.notFound();
    return c.json<Me>({ chapter: { slug, name }, member });
  })
  // What the chapter holds, until playbooks and tasks have routes of their own (Epics 3 and 5).
  .get('/contents', async (c) => {
    const contents = await chapterStore(c.env, c.var.chapter.id).contentsFor(c.var.userId);
    return contents ? c.json<ChapterContents>(contents) : c.notFound();
  })
  .route('/connector', consent)
  .route('/invitations', invitations);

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
  .route('/sign-in', signIn)
  .route('/invitation', invitation)
  .route('/c/:chapter', chapter);
