import {
  newFeedbackSchema,
  type FeedbackRefusal,
  type OwnFeedbackList,
} from '@nucleate/shared/feedback';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';
import { bodyOf } from './body';

type Answer =
  OwnFeedbackList | { refused: FeedbackRefusal } | 'member-changed' | 'not-allowed' | undefined;

/**
 * App feedback (story 10.1; R22), under `/api/c/:chapter`, behind the session and membership
 * checks and bound to the tab's verified member (412 otherwise). Both routes return ONLY the
 * signed-in member's own feedback items, newest first.
 */
export const feedback = new Hono<InChapter>()
  .get('/feedback', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.ownFeedbackFor(c.var.userId, c.req.header('X-Expected-Member')));
  })
  .post('/feedback', async (c) => {
    const asked = await bodyOf(c, newFeedbackSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.sendFeedback(c.var.userId, asked, c.req.header('X-Expected-Member')),
    );
  });

function told(c: Context<InChapter>, answer: Answer) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (answer === 'not-allowed') return c.body(null, 403);
  if (!answer) return c.body(null, 404);
  return c.json(answer, 'refused' in answer ? 409 : 200);
}
