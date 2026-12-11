import {
  actionItemToTaskSchema,
  newOneOnOneActionItemSchema,
  newOneOnOneSchema,
  oneOnOneChangeSchema,
  type OneOnOneDetail,
  type OneOnOneList,
  type OneOnOneRefusal,
} from '@nucleate/shared/one-on-ones';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

type Answer =
  OneOnOneList | OneOnOneDetail | { refused: OneOnOneRefusal } | 'member-changed' | undefined;

/**
 * 1:1s (story 9.3), mounted at `/api/c/:chapter/one-on-ones`, behind session and membership
 * checks and bound to the member the tab opened as (`X-Expected-Member`, 412 otherwise).
 * Strictly private to each 1:1's two participants alone: any other member, including other leads,
 * receives 404.
 */
export const oneOnOnes = new Hono<InChapter>()
  .get('/', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.oneOnOnesFor(c.var.userId, c.req.header('X-Expected-Member')));
  })
  .post('/', async (c) => {
    const asked = await bodyOf(c, newOneOnOneSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.planOneOnOne(c.var.userId, asked, c.req.header('X-Expected-Member')),
    );
  })
  .get('/:id', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.oneOnOneFor(c.var.userId, id, c.req.header('X-Expected-Member')));
  })
  .patch('/:id', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const change = await bodyOf(c, oneOnOneChangeSchema);
    if (!change) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.updateOneOnOne(c.var.userId, id, change, c.req.header('X-Expected-Member')),
    );
  })
  .post('/:id/action-items', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const asked = await bodyOf(c, newOneOnOneActionItemSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.addOneOnOneActionItem(c.var.userId, id, asked, c.req.header('X-Expected-Member')),
    );
  })
  .delete('/:id/action-items/:itemId', async (c) => {
    const id = idIn(c);
    const itemId = idIn(c, 'itemId');
    if (!id || !itemId) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.removeOneOnOneActionItem(
        c.var.userId,
        id,
        itemId,
        c.req.header('X-Expected-Member'),
      ),
    );
  })
  .post('/:id/action-items/:itemId/task', async (c) => {
    const id = idIn(c);
    const itemId = idIn(c, 'itemId');
    if (!id || !itemId) return c.notFound();
    const asked = await bodyOf(c, actionItemToTaskSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.turnActionItemIntoTask(
        c.var.userId,
        id,
        itemId,
        asked,
        c.req.header('X-Expected-Member'),
      ),
    );
  });

function told(c: Context<InChapter>, answer: Answer) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (!answer) return c.body(null, 404);
  return c.json(answer, 'refused' in answer ? 409 : 200);
}
