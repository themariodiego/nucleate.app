import {
  memberChangeSchema,
  removeAwaitingNameSchema,
  type memberStatuses,
  type People,
  type Person,
} from '@nucleate/shared';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import type { Approval } from '../connector/connector';
import { endApprovals } from '../connector/consent';
import { applyPendingMailStops } from '../auth/mail-stops';
import { openDirectory } from '../directory/directory';
import { memberships } from '../directory/schema';
import type { InChapter } from './api';

type Standing = (typeof memberStatuses)[number];

/**
 * Makes the directory say what the chapter's store says of one member: a membership row while they
 * are active, and none, with their approvals of the connector ended, while they are paused or
 * removed. It asks the store how the member stands after each step and goes again while the
 * answer differs, so that a pause and a resume that cross leave the directory as the store has
 * them. A lead who asks again after a step failed has it finished: removing or pausing somebody
 * who is so already is answered as the first time was.
 */
async function settle(
  env: Env,
  origin: string,
  theirs: Approval,
  standing: () => Promise<Standing | undefined>,
  onActive: () => Promise<void>,
) {
  const directory = openDirectory(env);
  const { userId, chapterId } = theirs;
  const theirRow = and(eq(memberships.userId, userId), eq(memberships.chapterId, chapterId));
  let done: Standing | undefined;
  // Each further turn follows a change that another request made in between: a few are plenty.
  for (let turn = 0; turn < 3; turn += 1) {
    const now = await standing();
    if (!now || now === done) return;
    if (now === 'active') {
      await directory
        .insert(memberships)
        .values({ ...theirs, createdAt: clock.now() })
        .onConflictDoNothing();
      await onActive();
    } else {
      await directory.delete(memberships).where(theirRow);
      await endApprovals(env, origin, theirs);
    }
    done = now;
  }
}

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
 * directory that is a step behind lets nobody in. A new role is the store's alone and leaves the
 * directory as it is.
 */
export const people = new Hono<InChapter>()
  .get('/people', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    if (c.req.query('awaitingName') === '1') {
      const expected = c.req.header('X-Expected-Member');
      if (!expected) return c.body(null, 400);
      const list = await store.awaitingName(c.var.userId, expected);
      if (list === 'identity') return c.body(null, 412);
      return list ? c.json(list) : c.body(null, 403);
    }
    const found = await store.peopleFor(c.var.userId, c.req.header('X-Expected-Member'));
    if (found === null) return c.body(null, 412);
    return found ? c.json<People>({ people: found }) : c.notFound();
  })
  .patch('/people/:id', async (c) => {
    const asked = memberChangeSchema
      .or(removeAwaitingNameSchema)
      .safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    const [chapter, id, actor] = [c.var.chapter, c.req.param('id'), c.var.userId];
    const store = chapterStore(c.env, chapter);
    const pending = 'awaitingName' in asked.data ? asked.data : undefined;
    const change = 'status' in asked.data ? { status: asked.data.status } : asked.data;
    const answer = await store.changeMember(
      actor,
      id,
      change,
      clock.now(),
      pending,
      c.req.header('X-Expected-Member'),
    );
    if (!answer) return c.body(null, 403);
    if ('refused' in answer) {
      if (answer.refused === 'identity') return c.body(null, 412);
      return answer.refused === 'gone' ? c.notFound() : c.json({ refused: answer.refused }, 409);
    }
    if ('status' in asked.data) {
      // Read by the member's id, not through the asker: a lead who paused themselves, or who was
      // made a member a moment ago, still has the directory say what the store says.
      const standing = () => store.standingOf(id);
      const theirs = { userId: answer.userId, chapterId: chapter.id };
      await settle(c.env, new URL(c.req.url).origin, theirs, standing, () =>
        applyPendingMailStops(c.env, chapter, answer.userId),
      );
    }
    return c.json<Person>(answer.person);
  });
