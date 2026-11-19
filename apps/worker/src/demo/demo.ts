import type { ChapterList, Roster } from '@nucleate/shared';
import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/d1';
import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { chapterStore } from '../chapter/chapter-store';
import { chapters, memberships, users } from '../directory/schema';
import { demoChapters } from './demo-data';

/** Wipes the directory and the demo chapters' stores, then loads Alpha and Beta again. */
export async function resetDemoData(env: Env, now: Date): Promise<void> {
  const directory = drizzle(env.DIRECTORY, { casing: 'snake_case' });
  const people = demoChapters.flatMap((chapter) =>
    chapter.people.map(({ userId, email }) => ({ userId, email, chapterId: chapter.id })),
  );
  await directory.batch([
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
      id: crypto.randomUUID(),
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
  const directory = drizzle(env.DIRECTORY, { casing: 'snake_case' });
  return directory
    .select({ slug: chapters.slug, name: chapters.name })
    .from(chapters)
    .orderBy(chapters.slug);
}

/** Reads one chapter's people from that chapter's store, and from no other. */
export async function readRoster(env: Env, slug: string): Promise<Roster | undefined> {
  const directory = drizzle(env.DIRECTORY, { casing: 'snake_case' });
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
    await resetDemoData(c.env, new Date());
    return c.body(null, 204);
  })
  .get('/chapters', async (c) => c.json(await listChapters(c.env)))
  .get('/chapters/:slug/roster', async (c) => {
    const roster = await readRoster(c.env, c.req.param('slug'));
    return roster ? c.json(roster) : c.notFound();
  });
