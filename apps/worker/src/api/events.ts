import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';
import { calendarFile } from './calendar';

export const events = new Hono<InChapter>()
  .get('/', async (c) => {
    const result = await chapterStore(c.env, c.var.chapter).eventsFor(c.var.userId);
    return result ? c.json(result) : c.notFound();
  })
  .get('/:id', async (c) => {
    const event = await chapterStore(c.env, c.var.chapter).eventFor(
      c.var.userId,
      c.req.param('id'),
    );
    return event ? c.json(event) : c.notFound();
  })
  .get('/:id/calendar', async (c) => {
    const event = await chapterStore(c.env, c.var.chapter).eventFor(
      c.var.userId,
      c.req.param('id'),
    );
    if (!event) return c.notFound();
    return c.body(calendarFile(c.var.chapter.id, event), 200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="event.ics"',
    });
  });
