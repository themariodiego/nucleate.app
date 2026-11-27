import { idInChapterSchema } from '@nucleate/shared';
import type { Context } from 'hono';
import type { InChapter } from './api';

/** The body of a request, read by its schema: nothing at all when it cannot be used. */
export async function bodyOf<Body>(
  c: Context<InChapter>,
  schema: { safeParse: (body: unknown) => { success: true; data: Body } | { success: false } },
) {
  const read = schema.safeParse(await c.req.json().catch(() => undefined));
  return read.success ? read.data : undefined;
}

/** An id as it stands in an address, named `id` or otherwise, or nothing for one that is no id of this chapter's shape. */
export const idIn = (c: Context<InChapter>, named = 'id') => {
  const id = c.req.param(named);
  return idInChapterSchema.safeParse(id).success ? id : undefined;
};
