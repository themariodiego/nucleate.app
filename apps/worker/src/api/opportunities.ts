import {
  newOpportunitySchema,
  opportunitySaveSchema,
  type Opportunities,
  type OpportunityRefusal,
} from '@nucleate/shared/opportunities';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

type Answer =
  Opportunities | { refused: OpportunityRefusal } | 'member-changed' | 'not-allowed' | undefined;

/**
 * Opportunities (story 9.4; R21), under `/api/c/:chapter`, behind the session and membership
 * checks and bound to the tab's verified member (412 otherwise). Every route answers with the
 * chapter's current open opportunities for the asking member, with their own private saved flags.
 */
export const opportunities = new Hono<InChapter>()
  .get('/opportunities', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.opportunitiesFor(c.var.userId, c.req.header('X-Expected-Member')));
  })
  .post('/opportunities', async (c) => {
    const asked = await bodyOf(c, newOpportunitySchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.postOpportunity(c.var.userId, asked, c.req.header('X-Expected-Member')),
    );
  })
  .put('/opportunities/:id/save', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const asked = await bodyOf(c, opportunitySaveSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.setOpportunitySaved(
        c.var.userId,
        id,
        asked.saved,
        c.req.header('X-Expected-Member'),
      ),
    );
  });

function told(c: Context<InChapter>, answer: Answer) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (answer === 'not-allowed') return c.body(null, 403);
  if (!answer) return c.body(null, 404);
  return c.json(answer, 'refused' in answer ? 409 : 200);
}
