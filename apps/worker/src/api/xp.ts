import { xpCorrectionSchema, xpCursorSchema } from '@nucleate/shared/xp-history';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

/**
 * A member's XP (story 8.1), under `/api/c/:chapter`, behind the session and the membership check
 * like every route of a chapter, and bound to the member the tab was opened as (412 otherwise).
 * `GET /xp` is the asker's own history: its address names nobody, so there is no way to ask for
 * anybody else's. `PUT /people/:id/xp-corrections/:correction` is a lead's correction of another
 * member's XP, under an id the lead's page made: sent twice, it is one correction, and the answer
 * is what the ledger holds. Who may is the store's answer, by the one permissions function.
 * `GET /progress` is the asker's own level, streak and milestones (story 8.3), which name nobody
 * either: a lead is answered their own.
 */
export const xp = new Hono<InChapter>()
  .get('/xp', async (c) => {
    const before = xpCursorSchema.optional().safeParse(c.req.query('before'));
    if (!before.success) return c.body(null, 400);
    const history = await chapterStore(c.env, c.var.chapter).xpHistoryFor(
      c.var.userId,
      before.data,
      c.req.header('X-Expected-Member'),
    );
    if (history === 'member-changed') return c.body(null, 412);
    return history ? c.json(history) : c.notFound();
  })
  .get('/progress', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.progressFor(c.var.userId, c.req.header('X-Expected-Member'));
    if (answer === 'member-changed') return c.body(null, 412);
    return answer ? c.json(answer) : c.notFound();
  })
  .put('/people/:id/xp-corrections/:correction', async (c) => {
    const [member, id] = [idIn(c), idIn(c, 'correction')];
    if (!member || !id) return c.notFound();
    const asked = await bodyOf(c, xpCorrectionSchema);
    if (!asked) return c.body(null, 400);
    const answer = await chapterStore(c.env, c.var.chapter).correctXp(
      c.var.userId,
      member,
      id,
      asked,
      c.req.header('X-Expected-Member'),
    );
    if (answer === 'member-changed') return c.body(null, 412);
    if (answer === 'not-allowed') return c.body(null, 403);
    if (!answer) return c.notFound();
    return c.json(answer, 'refused' in answer ? 409 : 200);
  });
