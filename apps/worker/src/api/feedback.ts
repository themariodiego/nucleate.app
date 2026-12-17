import {
  handleFeedbackSchema,
  newFeedbackSchema,
  passFeedbackSchema,
  type FeedbackRefusal,
  type LeadFeedbackList,
  type OwnFeedbackList,
} from '@nucleate/shared/feedback';
import { Hono, type Context } from 'hono';
import { deliverMaintainerFeedback } from '../chapter/app-feedback';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

type Answer =
  | OwnFeedbackList
  | LeadFeedbackList
  | { refused: FeedbackRefusal }
  | 'member-changed'
  | 'not-allowed'
  | undefined;

/**
 * App feedback (stories 10.1 and 10.2; R22), under `/api/c/:chapter`, behind the session and
 * membership checks and bound to the tab's verified member (412 otherwise).
 * - `GET`/`POST /feedback` return ONLY the signed-in member's own feedback items.
 * - `GET /feedback/inbox`, `PATCH /feedback/:id` and `POST /feedback/:id/pass` are lead-only.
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
  })
  .get('/feedback/inbox', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.leadFeedbackFor(c.var.userId, c.req.header('X-Expected-Member')));
  })
  .patch('/feedback/:id', async (c) => {
    const id = idIn(c);
    if (!id) return c.body(null, 404);
    const asked = await bodyOf(c, handleFeedbackSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.handleFeedback(c.var.userId, id, asked, c.req.header('X-Expected-Member')),
    );
  })
  .post('/feedback/:id/pass', async (c) => {
    const id = idIn(c);
    if (!id) return c.body(null, 404);
    const asked = await bodyOf(c, passFeedbackSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.passFeedbackToMaintainers(
      c.var.userId,
      id,
      c.var.chapter.name,
      c.req.header('X-Expected-Member'),
    );
    if (!answer || typeof answer === 'string') return told(c, answer);
    if (answer.handoff) {
      const now = clock.now();
      const outcome = await deliverMaintainerFeedback(
        c.env,
        c.var.chapter.slug,
        answer.handoff,
        now,
        { requestUrl: c.req.url },
      );
      if (outcome === 'delivered') {
        await store.confirmMaintainerFeedbackDelivered(c.var.userId, id, now);
      } else if (outcome === 'skipped' || outcome === 'failed') {
        await store.stopMaintainerFeedbackRetry(c.var.userId, id, now);
      }
    }
    return c.json(answer.list, 200);
  });

function told(c: Context<InChapter>, answer: Answer) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (answer === 'not-allowed') return c.body(null, 403);
  if (!answer) return c.body(null, 404);
  return c.json(answer, 'refused' in answer ? 409 : 200);
}
