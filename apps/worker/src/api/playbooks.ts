import { changeGuideSchema, createGuideSchema, suggestionSchema } from '@nucleate/shared';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

const store = (c: Context<InChapter>) => chapterStore(c.env, c.var.chapter);
const writing = (
  c: Context<InChapter>,
  result: 'member-changed' | 'forbidden' | 'missing' | 'conflict' | 'saved' | undefined,
  success: 200 | 204,
) => {
  if (!result || result === 'forbidden') return c.body(null, 403);
  if (result === 'member-changed') return c.body(null, 412);
  if (result === 'missing') return c.notFound();
  if (result === 'conflict') return c.body(null, 409);
  return c.body(null, success);
};
export const playbooks = new Hono<InChapter>()
  .get('/', async (c) => {
    const guides = await store(c).playbooksFor(c.var.userId, c.req.header('X-Expected-Member'));
    if (guides === null) return c.body(null, 412);
    return guides ? c.json(guides) : c.notFound();
  })
  .post('/', async (c) => {
    const write = await bodyOf(c, createGuideSchema);
    if (!write) return c.body(null, 400);
    return writing(c, await store(c).publishGuide(c.var.userId, write.id, write, clock.now()), 200);
  })
  .put('/:id', async (c) => {
    const id = idIn(c);
    const change = await bodyOf(c, changeGuideSchema);
    if (!id || !change) return c.body(null, 400);
    return writing(c, await store(c).publishGuide(c.var.userId, id, change, clock.now()), 200);
  })
  .get('/:id/versions', async (c) => {
    const id = idIn(c);
    if (!id) return c.body(null, 400);
    const versions = await store(c).guideVersions(c.var.userId, id);
    if (versions === 'forbidden') return c.body(null, 403);
    return versions ? c.json(versions) : c.notFound();
  })
  .put('/:id/suggestions', async (c) => {
    const id = idIn(c);
    const entry = await bodyOf(c, suggestionSchema);
    if (!id || !entry) return c.body(null, 400);
    return writing(
      c,
      await store(c).suggestGuideChange(
        c.var.userId,
        id,
        entry.id,
        entry.body,
        clock.now(),
        entry.expectedMember,
      ),
      204,
    );
  })
  .get('/:id/suggestions', async (c) => {
    const id = idIn(c);
    if (!id) return c.body(null, 400);
    const entries = await store(c).guideSuggestions(
      c.var.userId,
      id,
      c.req.header('X-Expected-Member'),
    );
    if (entries === null) return c.body(null, 412);
    return entries ? c.json(entries) : c.notFound();
  });
