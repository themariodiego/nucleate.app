import { Hono } from 'hono';
import { askerHeader, chapterStore } from '../chapter/doors';
import type { InChapter } from './api';

/**
 * A chapter's open tabs (story 3.2): `GET /api/c/:chapter/live` takes a browser tab's websocket
 * into the chapter's store, behind the session and the membership check like every route of a
 * chapter, so that the store can tell the tab when something changed. It is asked from a page of
 * the app itself alone, as every change is (`fromOwnPage` covers no GET, so this route asks
 * itself): 403 for any other page, 426 for a request that is no websocket. The request the store
 * gets is made here, with the member's id from the session in one header and nothing of the
 * browser's own: so the store's `fetch` has an asker it can trust, and refuses anybody who is not
 * an active member there, whatever the directory said.
 */
export const live = new Hono<InChapter>().get('/', async (c) => {
  if (c.req.header('Origin') !== new URL(c.req.url).origin) return c.body(null, 403);
  if (c.req.header('Upgrade') !== 'websocket') return c.body(null, 426);
  const tab = new Request(c.req.url, {
    headers: { Upgrade: 'websocket', [askerHeader]: c.var.userId },
  });
  return chapterStore(c.env, c.var.chapter).fetch(tab);
});
