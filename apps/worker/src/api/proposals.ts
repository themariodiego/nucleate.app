import { newProposalSchema } from '@nucleate/shared';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

export const proposals = new Hono<InChapter>()
  .get('/', async (c) => {
    const list = await chapterStore(c.env, c.var.chapter).proposalsFor(
      c.var.userId,
      c.req.header('X-Expected-Member'),
    );
    if (list === 'member-changed') return c.body(null, 412);
    return list ? c.json(list) : c.notFound();
  })
  .get('/:id', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const proposal = await chapterStore(c.env, c.var.chapter).proposalFor(
      c.var.userId,
      id,
      c.req.header('X-Expected-Member'),
    );
    if (proposal === 'member-changed') return c.body(null, 412);
    return proposal ? c.json(proposal) : c.notFound();
  })
  .post('/', async (c) => {
    const input = await bodyOf(c, newProposalSchema);
    if (!input) return c.body(null, 400);
    const result = await chapterStore(c.env, c.var.chapter).submitProposal(c.var.userId, input);
    if (result === 'member-changed') return c.body(null, 412);
    if (result === 'conflict' || result === 'currency-changed')
      return c.json({ refused: result }, 409);
    return result === 'saved' ? c.body(null, 204) : c.notFound();
  });
