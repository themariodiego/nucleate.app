import {
  createDraftSchema,
  decisionSchema,
  editDraftSchema,
} from '@nucleate/shared/event-planning';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { Desk } from '../chapter/event-planning';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

type Chapter = Context<InChapter>;
const store = (c: Chapter) => chapterStore(c.env, c.var.chapter);
const answered = (c: Chapter, result: string | undefined) => {
  if (result === 'member-changed') return c.body(null, 412);
  if (result === 'conflict') return c.body(null, 409);
  return result === 'saved' ? c.body(null, 204) : c.notFound();
};
function reads(desk: Desk) {
  const read = async (c: Chapter, id?: string) => {
    const result = await store(c).planning(
      c.var.userId,
      desk,
      id,
      c.req.header('X-Expected-Member'),
    );
    if (result === 'member-changed') return c.body(null, 412);
    return result ? c.json(result) : c.notFound();
  };
  return new Hono<InChapter>()
    .get('/', (c) => read(c))
    .get('/:id', (c) => {
      const id = idIn(c);
      return id ? read(c, id) : c.notFound();
    });
}
export const reviews = reads('proposal-reviews').post('/:id', async (c) => {
  const id = idIn(c),
    input = await bodyOf(c, decisionSchema);
  if (!id) return c.notFound();
  if (!input) return c.body(null, 400);
  return answered(c, await store(c).decideProposal(c.var.userId, id, input));
});
export const drafts = reads('event-drafts')
  .post('/', async (c) => {
    const input = await bodyOf(c, createDraftSchema);
    if (!input) return c.body(null, 400);
    return answered(c, await store(c).createEventDraft(c.var.userId, input));
  })
  .put('/:id', async (c) => {
    const id = idIn(c),
      input = await bodyOf(c, editDraftSchema);
    if (!id) return c.notFound();
    if (!input) return c.body(null, 400);
    return answered(c, await store(c).editEventDraft(c.var.userId, id, input));
  });
