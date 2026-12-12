import { formatHealthCsv, healthExportFilename, type ChapterHealth } from '@nucleate/shared/health';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import type { InChapter } from './api';

/**
 * Chapter health routes (story 10.3; R23), under `/api/c/:chapter/health`, behind the session
 * and chapter membership check and bound to the opening member (`X-Expected-Member`, 412
 * otherwise). Leads alone may read or export chapter health; coordinators and members receive 403.
 */
export const health = new Hono<InChapter>()
  .get('/', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.healthFor(
      c.var.userId,
      c.var.chapter.name,
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    if (answer === 'member-changed') return c.body(null, 412);
    if (!answer) return c.body(null, 403);
    return c.json<ChapterHealth>(answer);
  })
  .get('/export', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.healthFor(
      c.var.userId,
      c.var.chapter.name,
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    if (answer === 'member-changed') return c.body(null, 412);
    if (!answer) return c.body(null, 403);
    const csv = formatHealthCsv(answer);
    const filename = healthExportFilename(c.var.chapter.slug, answer.asOfDate);
    return c.body(csv, 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
  });
