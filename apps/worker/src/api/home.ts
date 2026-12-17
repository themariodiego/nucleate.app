import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';

/**
 * Member-scoped Home at-a-glance snapshot (story 4.3).
 * Never names a member in the address so every caller receives only their own private focus and
 * weekly figures alongside public chapter context.
 */
export const home = new Hono<InChapter>().get('/', async (c) => {
  const snapshot = await chapterStore(c.env, c.var.chapter).homeFor(
    c.var.userId,
    c.req.header('X-Expected-Member'),
  );
  if (snapshot === 'member-changed') return c.body(null, 412);
  return snapshot ? c.json(snapshot) : c.notFound();
});
