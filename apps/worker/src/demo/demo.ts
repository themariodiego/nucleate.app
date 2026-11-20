import type { ChapterList, Roster } from '@nucleate/shared';
import { eq, notInArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { startSession } from '../auth/session';
import { chapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { chapters, memberships, sessions, users } from '../directory/schema';
import { demoChapters } from './demo-data';

/**
 * Wipes the directory and the demo chapters' stores, then loads Alpha and Beta again. Everything is
 * swapped in one step, and a demo person keeps their ids and their session, so a test that is
 * signed in while another resets the data notices nothing.
 */
export async function resetDemoData(env: Env, now: Date): Promise<void> {
  const directory = openDirectory(env);
  const people = demoChapters.flatMap((chapter) =>
    chapter.people.map(({ userId, email }) => ({ userId, email, chapterId: chapter.id })),
  );
  const demoUsers = people.map(({ userId }) => userId);
  await directory.batch([
    // A batch is one transaction. Its foreign keys are checked at its end, so the sessions of demo
    // people can point at rows that are deleted and written again on the way.
    directory.run(sql`PRAGMA defer_foreign_keys = on`),
    directory.delete(sessions).where(notInArray(sessions.userId, demoUsers)),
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

/**
 * The one exception to "each chapter on its own" (docs/ARCHITECTURE.md, section 4; question Q26):
 * these routes touch chapter stores without a membership check. Demo data can be wiped, so they
 * answer only where no real member can be, and only to the holder of the seed token. Only the reset
 * reaches more than one chapter. A roster request reaches the one chapter it names.
 */
export const demo = new Hono<{ Bindings: Env }>()
  .use(async (c, next) => {
    if (c.env.ENVIRONMENT !== 'local' || !c.env.SEED_TOKEN) return c.notFound();
    return bearerAuth<{ Bindings: Env }>({ token: c.env.SEED_TOKEN })(c, next);
  })
  .post('/reset', async (c) => {
    await resetDemoData(c.env, clock.now());
    return c.body(null, 204);
  })
  // The demo door: a session for a demo person, such as `alpha.lead`, with no password and no email.
  // It ends in the one way to be signed in, and opens for nobody who is not in the demo data.
  .post('/session/:person', async (c) => {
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
  .get('/chapters', async (c) => c.json(await listChapters(c.env)))
  .get('/chapters/:slug/roster', async (c) => {
    const roster = await readRoster(c.env, c.req.param('slug'));
    return roster ? c.json(roster) : c.notFound();
  });
