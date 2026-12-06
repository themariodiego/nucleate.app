import {
  photoLimits,
  profileSchema,
  type Me,
  type OwnProfile,
  type Person,
} from '@nucleate/shared';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import type { InChapter } from './api';

/** Whether bytes begin as every JPEG file does. What a request says of its body is not enough. */
const isJpeg = (bytes: ArrayBuffer) =>
  [0xff, 0xd8, 0xff].every((byte, at) => new Uint8Array(bytes, 0, 3)[at] === byte);

/**
 * Profiles (story 2.4), under `/api/c/:chapter`, behind the session and the membership check like
 * every route of a chapter. A member reads and changes their own profile at `/me`, which only ever
 * names the signed-in person; any member of the chapter reads another's at `/people/:id`, and a
 * photo at `/photos/:id`. The store answers nothing for anybody who is not one of its members.
 */
export const profiles = new Hono<InChapter>()
  .get('/me', async (c) => {
    const { slug, name } = c.var.chapter;
    const me = await chapterStore(c.env, c.var.chapter).meOf(c.var.userId);
    if (!me) return c.notFound();
    const expected = c.req.header('X-Expected-Member');
    if (expected !== undefined && expected !== me.member.id) return c.body(null, 412);
    return c.json<Me>({ chapter: { slug, name, accent: me.accent }, member: me.member });
  })
  .put('/me', async (c) => {
    const asked = profileSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const saved = await store.saveProfile(
      c.var.userId,
      asked.data,
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    if (saved === 'member-changed') return c.body(null, 412);
    return saved ? c.json<OwnProfile>(saved) : c.notFound();
  })
  // A photo is made small in the browser: what arrives here is a JPEG of a few kilobytes, and
  // anything larger is refused before it is read whole.
  .put(
    '/me/photo',
    bodyLimit({ maxSize: photoLimits.mostBytes, onError: (c) => c.body(null, 413) }),
    async (c) => {
      if (c.req.header('Content-Type') !== 'image/jpeg') return c.body(null, 415);
      const jpeg = await c.req.arrayBuffer();
      if (jpeg.byteLength < 3 || !isJpeg(jpeg)) return c.body(null, 400);
      const store = chapterStore(c.env, c.var.chapter);
      const photo = await store.keepPhoto(
        c.var.userId,
        jpeg,
        clock.now(),
        c.req.header('X-Expected-Member'),
      );
      if (photo === 'member-changed') return c.body(null, 412);
      return photo ? c.json({ photo }) : c.notFound();
    },
  )
  .delete('/me/photo', async (c) => {
    const removed = await chapterStore(c.env, c.var.chapter).removePhoto(
      c.var.userId,
      c.req.header('X-Expected-Member'),
    );
    if (removed === 'member-changed') return c.body(null, 412);
    return removed ? c.body(null, 204) : c.notFound();
  })
  .get('/people/:id', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    const person = await store.personFor(
      c.var.userId,
      c.req.param('id'),
      c.req.header('X-Expected-Member'),
    );
    if (person === null) return c.body(null, 412);
    return person ? c.json<Person>(person) : c.notFound();
  })
  .get('/photos/:id', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    const jpeg = await store.photoFor(c.var.userId, c.req.param('id'));
    return jpeg ? c.body(jpeg, 200, { 'Content-Type': 'image/jpeg' }) : c.notFound();
  });
