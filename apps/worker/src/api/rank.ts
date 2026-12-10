import { newSeasonSchema, rankChoiceSchema } from '@nucleate/shared/rank';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

/**
 * Rank, the week's board (story 8.2), under `/api/c/:chapter`, behind the session and the
 * membership check like every route of a chapter, and bound to the member the tab was opened as
 * (412 otherwise). Neither address names a member: each answers the asker's own Rank, and the one
 * change is the asker's own choice, which is the same however often it is sent. A lead starts a
 * season (story 8.4) under the id their page made, so that one sent twice is one season, and ends
 * one by its id, which ended once is ended; who may is the store's answer, by the one permissions
 * function. Each answers Rank as the lead is told it after it, or why it was refused (409).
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
  })
  .post('/rank/seasons', async (c) => {
    const asked = await bodyOf(c, newSeasonSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.startSeason(c.var.userId, asked, c.req.header('X-Expected-Member'));
    if (answer === 'member-changed') return c.body(null, 412);
    if (answer === 'not-allowed') return c.body(null, 403);
    if (!answer) return c.notFound();
    return c.json(answer, 'refused' in answer ? 409 : 200);
  })
  .post('/rank/seasons/:id/end', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.endSeason(c.var.userId, id, c.req.header('X-Expected-Member'));
    if (answer === 'member-changed') return c.body(null, 412);
    if (answer === 'not-allowed') return c.body(null, 403);
    return answer ? c.json(answer) : c.notFound();
  });
