import {
  newFileLinkSchema,
  updateFileLinkSchema,
  type FileLinkTargetKind,
} from '@nucleate/shared/file-links';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { FileLinksAnswer } from '../chapter/file-links';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

const targetRoutes: readonly [path: string, kind: FileLinkTargetKind][] = [
  ['/tasks/:id/links', 'task'],
  ['/playbooks/:id/links', 'playbook'],
  ['/events/:id/links', 'event'],
];

/**
 * Attached file links (story 11.6; R5), under `/api/c/:chapter`, behind the session and membership
 * checks and bound to the tab's verified member (412 otherwise). Links stay external — this router
 * never fetches remote URLs and never requests Google Drive access.
 */
export const fileLinks = new Hono<InChapter>();

for (const [path, kind] of targetRoutes) {
  fileLinks
    .get(path, async (c) => {
      const targetId = idIn(c);
      if (!targetId) return c.notFound();
      const store = chapterStore(c.env, c.var.chapter);
      return told(
        c,
        await store.fileLinksFor(c.var.userId, kind, targetId, c.req.header('X-Expected-Member')),
      );
    })
    .post(path, async (c) => {
      const targetId = idIn(c);
      if (!targetId) return c.notFound();
      const asked = await bodyOf(c, newFileLinkSchema);
      if (!asked) return c.body(null, 400);
      const store = chapterStore(c.env, c.var.chapter);
      return told(
        c,
        await store.attachFileLink(
          c.var.userId,
          kind,
          targetId,
          asked,
          c.req.header('X-Expected-Member'),
        ),
      );
    });
}

fileLinks
  .patch('/links/:id', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const asked = await bodyOf(c, updateFileLinkSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.renameFileLink(c.var.userId, id, asked, c.req.header('X-Expected-Member')),
    );
  })
  .delete('/links/:id', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.removeFileLink(c.var.userId, id, c.req.header('X-Expected-Member')));
  });

function told(c: Context<InChapter>, answer: FileLinksAnswer) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (answer === 'not-allowed') return c.body(null, 403);
  if (!answer) return c.body(null, 404);
  return c.json(answer, 'refused' in answer ? 409 : 200);
}
