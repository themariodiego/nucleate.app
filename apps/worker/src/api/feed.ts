import { feedCursorSchema } from '@nucleate/shared';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';

/** Home's news and its publication detail share the chapter session and membership checks. */
export const feed = new Hono<InChapter>()
  .get('/', async (c) => {
    const before = feedCursorSchema.optional().safeParse(c.req.query('before'));
    if (!before.success) return c.body(null, 400);
    const answer = await chapterStore(c.env, c.var.chapter).feedFor(c.var.userId, before.data);
    return answer ? c.json(answer) : c.notFound();
  })
  .get('/publications/:id', async (c) => {
    const answer = await chapterStore(c.env, c.var.chapter).publicationFor(
      c.var.userId,
      c.req.param('id'),
    );
    return answer ? c.json(answer) : c.notFound();
  });
