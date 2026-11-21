import { eq } from 'drizzle-orm';
import { openDirectory } from './directory';
import { chapters, memberships } from './schema';

/**
 * The chapters a user is a member of, from the directory. This is the one membership check: a
 * route of the app and a tool of the connector both look for a chapter here, among the person's
 * own, before either opens that chapter's store.
 */
export function chaptersOf(env: Env, userId: string) {
  return openDirectory(env)
    .select({ id: chapters.id, slug: chapters.slug, name: chapters.name })
    .from(chapters)
    .innerJoin(memberships, eq(memberships.chapterId, chapters.id))
    .where(eq(memberships.userId, userId))
    .orderBy(chapters.name);
}

/** A chapter as the directory has confirmed it for one person. */
export type OwnChapter = Awaited<ReturnType<typeof chaptersOf>>[number];
