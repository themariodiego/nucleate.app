import { signupChangeSchema } from '@nucleate/shared';
import { crewChange } from '@nucleate/shared/crew';
import { bodyOf } from './body';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';
import { calendarFile } from './calendar';

export const events = new Hono<InChapter>()
  .get('/', async (c) => {
    const result = await chapterStore(c.env, c.var.chapter).eventsFor(
      c.var.userId,
      c.req.header('X-Expected-Member'),
    );
    if (result === 'member-changed') return c.body(null, 412);
    return result ? c.json(result) : c.notFound();
  })
  .get('/:id', async (c) => {
    const event = await chapterStore(c.env, c.var.chapter).eventFor(
      c.var.userId,
      c.req.param('id'),
      c.req.header('X-Expected-Member'),
    );
    if (event === 'member-changed') return c.body(null, 412);
    return event ? c.json(event) : c.notFound();
  })
  .get('/:id/crew', async (c) => {
    const result = await chapterStore(c.env, c.var.chapter).crewFor(
      c.var.userId,
      c.req.param('id'),
      c.req.header('X-Expected-Member'),
    );
    if (result === 'identity') return c.body(null, 412);
    return !result || typeof result === 'string' ? c.notFound() : c.json(result);
  })
  .put('/:id/crew', async (c) => {
    const change = await bodyOf(c, crewChange);
    if (!change) return c.body(null, 400);
    const result = await chapterStore(c.env, c.var.chapter).crewFor(
      c.var.userId,
      c.req.param('id'),
      change,
    );
    if (!result || result === 'missing') return c.notFound();
    if (result === 'identity') return c.body(null, 412);
    if (result === 'forbidden') return c.body(null, 403);
    return typeof result === 'string' ? c.json({ refused: result }, 409) : c.json(result);
  })
  .put('/:id/signup', async (c) => {
    const change = await bodyOf(c, signupChangeSchema);
    if (!change) return c.body(null, 400);
    const result = await chapterStore(c.env, c.var.chapter).signup(
      c.var.userId,
      c.req.param('id'),
      change.expectedMember,
      change.joined,
      change.deviceZone,
    );
    if (result === 'member-changed') return c.body(null, 412);
    if (result === 'closed') return c.body(null, 409);
    return result ? c.json(result) : c.notFound();
  })
  .get('/:id/calendar', async (c) => {
    const event = await chapterStore(c.env, c.var.chapter).eventFor(
      c.var.userId,
      c.req.param('id'),
      c.req.header('X-Expected-Member'),
    );
    if (event === 'member-changed') return c.body(null, 412);
    if (!event) return c.notFound();
    return c.body(calendarFile(c.var.chapter.id, event), 200, {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="event.ics"',
    });
  });
