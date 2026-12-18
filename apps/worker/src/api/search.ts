import { searchQuerySchema, type SearchResults } from '@nucleate/shared/search';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import type { InChapter } from './api';

/**
 * Chapter-wide search across tasks, playbooks, events and people (story 4.5; N9).
 * Mounted under `/api/c/:chapter`, behind `signedIn` and `inChapter`, opening only the confirmed
 * chapter's store through `chapterStore`.
 */
export const search = new Hono<InChapter>().get('/', async (c) => {
  const parsed = searchQuerySchema.safeParse({ q: c.req.query('q') });
  if (!parsed.success) return c.body(null, 400);
  const answer = await chapterStore(c.env, c.var.chapter).searchFor(
    c.var.userId,
    parsed.data.q,
    clock.now(),
    c.req.header('X-Expected-Member'),
  );
  if (answer === 'member-changed') return c.body(null, 412);
  return answer ? c.json<SearchResults>(answer) : c.notFound();
});
