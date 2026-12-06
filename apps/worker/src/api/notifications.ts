import { mailPreferenceSchema, notificationReadSchema, type Notifications } from '@nucleate/shared';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import { applyPendingMailStops } from '../auth/mail-stops';
import { bodyOf } from './body';
import type { InChapter } from './api';

/**
 * What a member has been told (story 3.3, answer A4), under `/api/c/:chapter/notifications`,
 * behind the session and the membership check like every route of a chapter. The store answers
 * the asker's own notifications and nobody else's.
 */
export const notifications = new Hono<InChapter>()
  .get('/', async (c) => {
    const expected = c.req.header('X-Expected-Member');
    const answer = await chapterStore(c.env, c.var.chapter).notificationsFor(
      c.var.userId,
      c.req.query('unread') === '1',
      expected,
    );
    if (!answer) return expected ? c.body(null, 412) : c.notFound();
    return c.json<Notifications>(answer);
  })
  .get('/preferences', async (c) => {
    await applyPendingMailStops(c.env, c.var.chapter, c.var.userId);
    const expected = c.req.header('X-Expected-Member');
    const prefs = await chapterStore(c.env, c.var.chapter).mailPreferences(c.var.userId, expected);
    return prefs ? c.json(prefs) : expected ? c.body(null, 412) : c.notFound();
  })
  .put('/preferences', async (c) => {
    const value = mailPreferenceSchema.safeParse(await c.req.json().catch(() => null));
    if (!value.success) return c.body(null, 400);
    await applyPendingMailStops(c.env, c.var.chapter, c.var.userId);
    const { kind, enabled } = value.data;
    const expected = c.req.header('X-Expected-Member');
    const prefs = await chapterStore(c.env, c.var.chapter).changeMailPreference(
      c.var.userId,
      kind,
      enabled,
      expected,
    );
    return prefs ? c.json(prefs) : expected ? c.body(null, 412) : c.notFound();
  })
  .get('/count', async (c) => {
    const expected = c.req.header('X-Expected-Member');
    const count = await chapterStore(c.env, c.var.chapter).unreadCount(c.var.userId, expected);
    if (count === undefined) return expected ? c.body(null, 412) : c.notFound();
    return c.json({ count });
  })
  .post('/:id/read', async (c) => {
    const read = await bodyOf(c, notificationReadSchema);
    if (!read) return c.body(null, 400);
    const subject = await chapterStore(c.env, c.var.chapter).openNotification(
      c.var.userId,
      c.req.param('id'),
      read.expectedMember,
    );
    if (subject === 'member-changed') return c.body(null, 412);
    return subject ? c.json({ subject }) : c.notFound();
  });
