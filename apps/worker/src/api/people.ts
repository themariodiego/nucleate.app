import { memberChangeSchema, type People, type Person } from '@nucleate/shared';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import { endApprovals } from '../connector/consent';
import { openDirectory } from '../directory/directory';
import { memberships } from '../directory/schema';
import type { InChapter } from './api';

/**
 * A chapter's people (story 2.5), under `/api/c/:chapter`, behind the session and the membership
 * check like every route of a chapter: any member lists them, and a lead changes one. Who may is
 * the store's answer, by the one permissions function, and anybody else is answered 403.
 *
 * Whether somebody can open a chapter is the directory's membership row, which the one membership
 * check reads (`chaptersOf`): a member who is paused or removed loses it, so every route of the
 * chapter and the connector refuse them from their next request on, and what they approved for
 * the connector there ends. Their session stays: it may open another chapter of theirs. The store
 * decides first, in one transaction, and refuses a paused or removed member by itself too, so a
 * directory that is a step behind lets nobody in; the lead is told of a failure, and the list
 * they then load is what the store holds.
 */
export const people = new Hono<InChapter>()
  .get('/people', async (c) => {
    const found = await chapterStore(c.env, c.var.chapter.id).peopleFor(c.var.userId);
    return found ? c.json<People>({ people: found }) : c.notFound();
  })
  .patch('/people/:id', async (c) => {
    const asked = memberChangeSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    const { id: chapterId } = c.var.chapter;
    const store = chapterStore(c.env, chapterId);
    const answer = await store.changeMember(
      c.var.userId,
      c.req.param('id'),
      asked.data,
      clock.now(),
    );
    if (!answer) return c.body(null, 403);
    if ('refused' in answer) {
      return answer.refused === 'gone' ? c.notFound() : c.json({ refused: answer.refused }, 409);
    }
    const { userId, person } = answer;
    const directory = openDirectory(c.env);
    const theirs = { userId, chapterId };
    if (person.status === 'active') {
      await directory
        .insert(memberships)
        .values({ ...theirs, createdAt: clock.now() })
        .onConflictDoNothing();
    } else {
      const theirRow = and(eq(memberships.userId, userId), eq(memberships.chapterId, chapterId));
      await directory.delete(memberships).where(theirRow);
      await endApprovals(c.env, new URL(c.req.url).origin, theirs);
    }
    return c.json<Person>(person);
  });
