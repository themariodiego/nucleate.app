import type { Roster } from '@nucleate/shared';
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

/** Reads every chapter in the directory with the people in its store. */
export async function readRoster(env: Env): Promise<Roster> {
  const directory = drizzle(env.DIRECTORY, { casing: 'snake_case' });
  const rows = await directory.select().from(chapters).orderBy(chapters.slug);
  return Promise.all(
    rows.map(async ({ id, slug, name }) => {
      const people = await chapterStore(env, id).listMembers();
      return {
        slug,
        name,
        members: people.map((person) => ({ name: person.name, role: person.role })),
      };
    }),
  );
}

/**
 * Demo data can be wiped, so these routes answer only where no real member can be, and only to the
 * holder of the seed token. They are the one place that walks over chapters, one store at a time.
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
  .get('/roster', async (c) => c.json(await readRoster(c.env)));
