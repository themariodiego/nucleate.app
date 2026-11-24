import { settingsChangeSchema, type ChapterSettings } from '@nucleate/shared';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { chapters } from '../directory/schema';
import type { InChapter } from './api';

/**
 * Makes the directory say the chapter's name as its store keeps it. It asks the store for the name
 * after each step and goes again while the answer differs, so that two leads who rename the
 * chapter at the same moment leave the directory with the name the store has.
 */
async function settleName(env: Env, chapterId: string, kept: () => Promise<string | undefined>) {
  const directory = openDirectory(env);
  let done: string | undefined;
  // Each further turn follows a change that another request made in between: a few are plenty.
  for (let turn = 0; turn < 3; turn += 1) {
    const name = await kept();
    if (!name || name === done) return;
    await directory.update(chapters).set({ name }).where(eq(chapters.id, chapterId));
    done = name;
  }
}

/**
 * A chapter's settings (story 2.8), under `/api/c/:chapter/settings`, behind the session and the
 * membership check like every route of a chapter: a lead reads them with their history, and
 * changes one or several. Who may is the store's answer, by the one permissions function, and
 * anybody else is answered 403. What is asked is read by its schema before any store is: who made
 * a change and when is the store's and the server's clock's to say, never the request's.
 *
 * The chapter's name is the one setting the directory holds too, for the one membership check and
 * every list of a person's chapters. The store decides first, with the history's entry in the same
 * transaction; then the directory is made to say the same, after any change that finds it saying
 * otherwise, so a step that failed is finished by the lead's next change.
 */
export const settings = new Hono<InChapter>()
  .get('/', async (c) => {
    const { id, name } = c.var.chapter;
    const answer = await chapterStore(c.env, id).settingsFor(c.var.userId, name);
    return answer ? c.json<ChapterSettings>(answer) : c.body(null, 403);
  })
  .patch('/', async (c) => {
    const asked = settingsChangeSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    const { id, name } = c.var.chapter;
    const store = chapterStore(c.env, id);
    const answer = await store.changeSettings(c.var.userId, asked.data, name, clock.now());
    if (!answer) return c.body(null, 403);
    if (answer.settings.name !== name) await settleName(c.env, id, () => store.nameKept());
    return c.json<ChapterSettings>(answer);
  });
