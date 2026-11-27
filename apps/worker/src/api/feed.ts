import type { Feed } from '@nucleate/shared';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';

/**
 * The chapter's finished work and the member's own XP (story 3.5, answer A4: the small real feed
 * that stands in for Epic 4's), under `/api/c/:chapter/feed`, behind the session and the
 * membership check like every route of a chapter. The store answers the chapter's approvals, which
 * every member may see, and the asker's own XP.
 */
export const feed = new Hono<InChapter>().get('/', async (c) => {
  const answer = await chapterStore(c.env, c.var.chapter).feedFor(c.var.userId);
  return answer ? c.json<Feed>(answer) : c.notFound();
});
