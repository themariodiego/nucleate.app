import { eq } from 'drizzle-orm';
import { openDirectory } from './directory';
import { chapters, memberships } from './schema';

/** Every chapter this check has handed over, each confirmed for the person it was asked about. */
const handedOver = new WeakSet<object>();

/**
 * The chapters a user is a member of, from the directory. This is the one membership check: a
 * route of the app and a tool of the connector both look for a chapter here, among the person's
 * own, before either opens that chapter's store. What it hands over is the one thing a member's
 * store opens for (`chapterStore` in chapter/doors.ts), and it is frozen before it is marked: a
 * chapter that was confirmed stays the chapter it was confirmed as.
 */
export async function chaptersOf(env: Env, userId: string) {
  const found = await openDirectory(env)
    .select({ id: chapters.id, slug: chapters.slug, name: chapters.name })
    .from(chapters)
    .innerJoin(memberships, eq(memberships.chapterId, chapters.id))
    .where(eq(memberships.userId, userId))
    .orderBy(chapters.name);
  const mine = found.map((chapter) => Object.freeze(chapter));
  for (const chapter of mine) handedOver.add(chapter);
  return mine;
}

/** A chapter as the directory has confirmed it for one person. Nothing of it can be written. */
export type OwnChapter = Awaited<ReturnType<typeof chaptersOf>>[number];

/**
 * Whether this is a chapter the membership check handed over: the very one, not a copy of it and
 * not a chapter that somebody wrote out with the same words. The mark is kept in this file and
 * nothing outside it can set one; and since the chapter is frozen, its id, short name and name are
 * what the directory answered for as long as it exists. What the mark does not say is for whom
 * the check was made (docs/ARCHITECTURE.md, section 4, "How it is held").
 */
export const isConfirmed = (chapter: OwnChapter): boolean => handedOver.has(chapter);
