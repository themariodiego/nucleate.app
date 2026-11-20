import type { ChapterList, DemoPeople, Roster } from '@nucleate/shared';
import { eq, notInArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { createMiddleware } from 'hono/factory';
import { startSession } from '../auth/session';
import { chapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { chapters, memberships, sessions, users } from '../directory/schema';
import { demoChapters } from './demo-data';

/**
 * Wipes the directory and the demo chapters' stores, then loads Alpha and Beta again. Everything is
 * swapped in one step, and a demo person keeps their ids.
 *
 * In the local app a demo person keeps their session too, so a test that is signed in while
 * another resets the data notices nothing. Anywhere else, which is the preview, a reset ends every
 * session: the demo door makes one for whoever asks, and none of them outlives a deploy.
 */
export async function resetDemoData(env: Env, now: Date): Promise<void> {
  const directory = openDirectory(env);
  const people = demoChapters.flatMap((chapter) =>
    chapter.people.map(({ userId, email }) => ({ userId, email, chapterId: chapter.id })),
  );
  const demoUsers = people.map(({ userId }) => userId);
  const sessionsToEnd =
    env.ENVIRONMENT === 'local' ? notInArray(sessions.userId, demoUsers) : undefined;
  await directory.batch([
    // A batch is one transaction. Its foreign keys are checked at its end, so the sessions of demo
    // people can point at rows that are deleted and written again on the way.
    directory.run(sql`PRAGMA defer_foreign_keys = on`),
    directory.delete(sessions).where(sessionsToEnd),
    directory.delete(memberships),
    directory.delete(users),
    directory.delete(chapters),
    directory
      .insert(chapters)
      .values(demoChapters.map(({ id, slug, name }) => ({ id, slug, name, createdAt: now }))),
    directory
      .insert(users)
      .values(people.map(({ userId, email }) => ({ id: userId, email, createdAt: now }))),
    directory
      .insert(memberships)
      .values(people.map(({ userId, chapterId }) => ({ userId, chapterId, createdAt: now }))),
  ]);
  for (const chapter of demoChapters) {
    const rows = chapter.people.map(({ userId, name, role }) => ({
      id: `member-${userId}`,
      userId,
      name,
      role,
      createdAt: now,
    }));
    await chapterStore(env, chapter.id).replaceMembers(rows);
  }
}

/** Lists the chapters from the directory alone. No chapter's store is reached. */
export async function listChapters(env: Env): Promise<ChapterList> {
  return openDirectory(env)
    .select({ slug: chapters.slug, name: chapters.name })
    .from(chapters)
    .orderBy(chapters.slug);
}

/** Reads one chapter's people from that chapter's store, and from no other. */
export async function readRoster(env: Env, slug: string): Promise<Roster | undefined> {
  const directory = openDirectory(env);
  const chapter = await directory.select().from(chapters).where(eq(chapters.slug, slug)).get();
  if (!chapter) return undefined;
  const people = await chapterStore(env, chapter.id).listMembers();
  return {
    slug: chapter.slug,
    name: chapter.name,
    members: people.map((person) => ({ name: person.name, role: person.role })),
  };
}

interface Demo {
  Bindings: Env;
}

/** Lets a request through in the environments named. Anywhere else the route answers 404, as if it did not exist. */
const servedIn = (...environments: string[]) =>
  createMiddleware<Demo>(async (c, next) => {
    if (!environments.includes(c.env.ENVIRONMENT ?? '')) return c.notFound();
    await next();
  });

/** A seed token is 32 random bytes as 64 hex digits. Nothing limits guesses, so nothing shorter than half of that opens anything. */
const shortestSeedToken = 32;

/** Lets through the holder of the seed token alone: 401 without it, and 404 where no real token is set. */
const withSeedToken = createMiddleware<Demo>(async (c, next) => {
  const token = c.env.SEED_TOKEN;
  if (!token || token.length < shortestSeedToken) return c.notFound();
  return bearerAuth<Demo>({ token })(c, next);
});

/**
 * Lets through a request that a page of the app itself made: 403 for any other. A browser says
 * where a request comes from and a page cannot change it, so no other site can sign a visitor in.
 */
const fromOwnPage = createMiddleware<Demo>(async (c, next) => {
  if (c.req.header('Origin') !== new URL(c.req.url).origin) return c.body(null, 403);
  await next();
});

/**
 * The one exception to "each chapter on its own" (docs/ARCHITECTURE.md, section 4; question Q26):
 * these routes touch chapter data without a membership check. They are in a build for the local
 * app and the preview only, and answer only in the environments each names, where no real member
 * can be. What can change or list data asks for the seed token: the reset, which is the only route
 * that reaches more than one chapter, and the two that read, which the preview does not have. The
 * demo door asks for none. Behind it is nothing but the demo data, and it opens for demo people only.
 */
export const demo = new Hono<Demo>()
  .use(servedIn('local', 'preview'))
  .post('/reset', withSeedToken, async (c) => {
    await resetDemoData(c.env, clock.now());
    return c.body(null, 204);
  })
  // Who the demo door opens for, from the demo data itself: no store and no directory is asked.
  .get('/people', (c) =>
    c.json<DemoPeople>(
      demoChapters.map(({ slug, name, people }) => ({
        slug,
        name,
        people: people.map(({ person, name, role }) => ({ person, name, role })),
      })),
    ),
  )
  // The demo door: a session for a demo person, such as `alpha.lead`, with no password and no email.
  // It ends in the one way to be signed in, and opens for nobody who is not in the demo data.
  .post('/session/:person', fromOwnPage, async (c) => {
    const userId = `demo-${c.req.param('person')}`;
    const isDemoPerson = demoChapters.some(({ people }) =>
      people.some((person) => person.userId === userId),
    );
    const directory = openDirectory(c.env);
    const loaded = await directory.select().from(users).where(eq(users.id, userId)).get();
    if (!isDemoPerson || !loaded) return c.notFound();
    await startSession(c, userId);
    return c.body(null, 204);
  })
  .get('/chapters', servedIn('local'), withSeedToken, async (c) =>
    c.json(await listChapters(c.env)),
  )
  .get('/chapters/:slug/roster', servedIn('local'), withSeedToken, async (c) => {
    const roster = await readRoster(c.env, c.req.param('slug'));
    return roster ? c.json(roster) : c.notFound();
  });
