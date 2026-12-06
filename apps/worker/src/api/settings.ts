import {
  idInChapterSchema,
  settingsChangeSchema,
  type ChapterSettings,
  type SettingsChanged,
  type SettingsRefused,
} from '@nucleate/shared';
import { eq } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { chapters } from '../directory/schema';
import { reportOf } from '../report';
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
 * Answers what the store answered: the settings with their history, 403 for a member who may
 * not, or 409 with the reason for a change it refused. Where the store's name for the chapter is not the directory's, the directory is first made
 * to say the same. That step never fails the answer: the store has made the change and listed it,
 * so a directory that could not be written is told to the log, and the next reading or change of
 * the settings takes the step again.
 */
async function answered(
  c: Context<InChapter>,
  answer:
    | ChapterSettings
    | SettingsChanged
    | SettingsRefused
    | undefined
    | 'member-changed'
    | 'actor-required',
) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (answer === 'actor-required') return c.body(null, 400);
  if (!answer) return c.body(null, 403);
  if ('refused' in answer) return c.json<SettingsRefused>(answer, 409);
  const { id, name } = c.var.chapter;
  if (answer.settings.name !== name) {
    const store = chapterStore(c.env, c.var.chapter);
    await settleName(c.env, id, () => store.nameKept()).catch((error: unknown) => {
      console.error(reportOf(error, `${c.req.method} /api/c/:chapter/settings`));
    });
  }
  return c.json<ChapterSettings | SettingsChanged>(answer);
}

const patchSchema = settingsChangeSchema.safeExtend({
  expectedMember: idInChapterSchema.optional(),
});

/**
 * A chapter's settings (story 2.8), under `/api/c/:chapter/settings`, behind the session and the
 * membership check like every route of a chapter: a lead reads them with their history, and
 * changes one or several. Who may is the store's answer, by the one permissions function, and
 * anybody else is answered 403. What is asked is read by its schema before any store is: who made
 * a change and when is the store's and the server's clock's to say, never the request's.
 *
 * The chapter's name is the one setting the directory holds too, for the one membership check and
 * every list of a person's chapters. The store decides first, with the history's entry in the same
 * transaction; then the directory is made to say the same, by whichever of the two routes finds it
 * saying otherwise (`answered`).
 */
export const settings = new Hono<InChapter>()
  .get('/', async (c) => {
    const { name } = c.var.chapter;
    const store = chapterStore(c.env, c.var.chapter);
    return answered(
      c,
      await store.settingsFor(c.var.userId, name, c.req.header('X-Expected-Member')),
    );
  })
  .patch('/', async (c) => {
    const asked = patchSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    const { name } = c.var.chapter;
    const store = chapterStore(c.env, c.var.chapter);
    const { expectedMember, ...change } = asked.data;
    return answered(
      c,
      await store.changeSettings(c.var.userId, change, name, clock.now(), expectedMember),
    );
  });
