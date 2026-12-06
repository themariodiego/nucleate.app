import { cheerSchema, feedCommentSchema, feedCursorSchema } from '@nucleate/shared';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import { bodyOf } from './body';
import type { InChapter } from './api';

/** Home's news and its publication detail share the chapter session and membership checks. */
export const feed = new Hono<InChapter>()
  .get('/', async (c) => {
    const before = feedCursorSchema.optional().safeParse(c.req.query('before'));
    if (!before.success) return c.body(null, 400);
    const answer = await chapterStore(c.env, c.var.chapter).feedFor(
      c.var.userId,
      before.data,
      c.req.header('X-Expected-Member'),
    );
    if (answer === 'member-changed') return c.body(null, 412);
    return answer ? c.json(answer) : c.notFound();
  })
  .put('/:id/cheer', async (c) => {
    const asked = await bodyOf(c, cheerSchema);
    if (!asked) return c.body(null, 400);
    const answer = await chapterStore(c.env, c.var.chapter).feedbackFor(
      c.var.userId,
      c.req.param('id'),
      asked,
      c.req.header('X-Expected-Member'),
    );
    if (answer === 'member-changed') return c.body(null, 412);
    return answer ? c.json(answer) : c.notFound();
  })
  .get('/:id/comments', async (c) => {
    const answer = await chapterStore(c.env, c.var.chapter).feedbackFor(
      c.var.userId,
      c.req.param('id'),
      'read',
      c.req.header('X-Expected-Member'),
    );
    if (answer === 'member-changed') return c.body(null, 412);
    return answer ? c.json(answer) : c.notFound();
  })
  .put('/:id/comments', async (c) => {
    const asked = await bodyOf(c, feedCommentSchema);
    if (!asked) return c.body(null, 400);
    const answer = await chapterStore(c.env, c.var.chapter).feedbackFor(
      c.var.userId,
      c.req.param('id'),
      asked,
      c.req.header('X-Expected-Member'),
    );
    if (answer === 'member-changed') return c.body(null, 412);
    return answer ? c.json(answer) : c.notFound();
  })
  .get('/publications/:id', async (c) => {
    const answer = await chapterStore(c.env, c.var.chapter).publicationFor(
      c.var.userId,
      c.req.param('id'),
      c.req.header('X-Expected-Member'),
    );
    if (answer === 'member-changed') return c.body(null, 412);
    return answer ? c.json(answer) : c.notFound();
  });
