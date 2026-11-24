import { eq } from 'drizzle-orm';
import { openDirectory } from './directory';
import { chapters, memberships } from './schema';

/** Every chapter this check has handed over, each confirmed for the person it was asked about. */
const handedOver = new WeakSet<object>();

/**
 * The chapters a user is a member of, from the directory. This is the one membership check: a
 * route of the app and a tool of the connector both look for a chapter here, among the person's
 * own, before either opens that chapter's store. What it hands over is the one thing a member's
 * store opens for (`chapterStore` in chapter/doors.ts).
 */
export async function chaptersOf(env: Env, userId: string) {
  const mine = await openDirectory(env)
    .select({ id: chapters.id, slug: chapters.slug, name: chapters.name })
    .from(chapters)
    .innerJoin(memberships, eq(memberships.chapterId, chapters.id))
    .where(eq(memberships.userId, userId))
    .orderBy(chapters.name);
  for (const chapter of mine) handedOver.add(chapter);
  return mine;
}

/** A chapter as the directory has confirmed it for one person. */
export type OwnChapter = Awaited<ReturnType<typeof chaptersOf>>[number];

/**
 * Whether this is a chapter the membership check handed over: the very one, not a copy of it and
 * not a chapter that somebody wrote out with the same words. So what stands for "confirmed" cannot
 * be made anywhere but here.
 */
export const isConfirmed = (chapter: OwnChapter): boolean => handedOver.has(chapter);
