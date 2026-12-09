import { newPerkSchema, type PerkRefusal, type Perks } from '@nucleate/shared/perks';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

type Answer = Perks | { refused: PerkRefusal } | 'member-changed' | 'not-allowed' | undefined;

/**
 * Perks (story 8.5), under `/api/c/:chapter`, behind the session and the membership check like
 * every route of a chapter, and bound to the member the tab was opened as (412 otherwise). Each
 * answers the Perks page as the asker is told it after it, or why it was refused: 403 for what
 * their role or `can` does not allow, 409 with the reason for a perk listed under its id with
 * other words, or asked for by a member who does not qualify. A lead lists a perk under the id
 * their page made, so that one sent twice is one perk; a request is the asker's own, once for
 * each perk, and a confirmation is made once.
 */
export const perks = new Hono<InChapter>()
  .get('/perks', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.perksFor(c.var.userId, c.req.header('X-Expected-Member')));
  })
  .post('/perks', async (c) => {
    const asked = await bodyOf(c, newPerkSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.listPerk(c.var.userId, asked, c.req.header('X-Expected-Member')));
  })
  .put('/perks/:id/request', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.askForPerk(c.var.userId, id, c.req.header('X-Expected-Member')));
  })
  .post('/perk-requests/:id/confirm', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.confirmPerk(c.var.userId, id, c.req.header('X-Expected-Member')));
  });

/** The store's answer as the route says it. */
function told(c: Context<InChapter>, answer: Answer) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (answer === 'not-allowed') return c.body(null, 403);
  if (!answer) return c.body(null, 404);
  return c.json(answer, 'refused' in answer ? 409 : 200);
}
