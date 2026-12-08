import { rankChoiceSchema } from '@nucleate/shared/rank';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';
import { bodyOf } from './body';

/**
 * Rank, the week's board (story 8.2), under `/api/c/:chapter`, behind the session and the
 * membership check like every route of a chapter, and bound to the member the tab was opened as
 * (412 otherwise). Neither address names a member: each answers the asker's own Rank, and the one
 * change is the asker's own choice, which is the same however often it is sent.
 */
export const rank = new Hono<InChapter>()
  .get('/rank', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.rankFor(c.var.userId, c.req.header('X-Expected-Member'));
    if (answer === 'member-changed') return c.body(null, 412);
    return answer ? c.json(answer) : c.notFound();
  })
  .put('/rank/choice', async (c) => {
    const asked = await bodyOf(c, rankChoiceSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.chooseRank(
      c.var.userId,
      asked.takingPart,
      c.req.header('X-Expected-Member'),
    );
    if (answer === 'member-changed') return c.body(null, 412);
    return answer ? c.json(answer) : c.notFound();
  });
