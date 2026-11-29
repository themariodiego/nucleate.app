import type { Notifications } from '@nucleate/shared';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';

/**
 * What a member has been told (story 3.3, answer A4), under `/api/c/:chapter/notifications`,
 * behind the session and the membership check like every route of a chapter. The store answers
 * the asker's own notifications and nobody else's.
 */
export const notifications = new Hono<InChapter>().get('/', async (c) => {
  const answer = await chapterStore(c.env, c.var.chapter).notificationsFor(c.var.userId, c.req.query('unread') === '1');
  return answer ? c.json<Notifications>(answer) : c.notFound();
})
.get('/count', async (c) => {
  const count = await chapterStore(c.env, c.var.chapter).unreadCount(c.var.userId);
  return count === undefined ? c.notFound() : c.json({ count });
})
.post('/:id/read', async (c) => {
  const task = await chapterStore(c.env, c.var.chapter).openNotification(c.var.userId, c.req.param('id'));
  return task ? c.json({ task }) : c.notFound();
});
