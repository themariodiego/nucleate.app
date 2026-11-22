import {
  newChapterSchema,
  refusalOf,
  type ChapterRefusal,
  type NewChapter,
} from '@nucleate/shared';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { invitationTo } from '../auth/invitation';
import { holderOf } from '../auth/machine-token';
import { chapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { chapters } from '../directory/schema';
import { servedIn } from '../environment';

/**
 * Starts a chapter and invites its first lead. Nothing is left half-made: the chapter's store is
 * written first, and then, in one step, everything that makes the chapter exist: its row in the
 * directory, the invitation, and the email, which is the one thing that could not be taken back.
 * If that step fails, as it does when the short name is another chapter's, the store is taken back.
 *
 * The chapter's id is made here, at random, and is never something the request named; a store
 * that holds anything refuses to be started. So this can write to a chapter once, as it is made,
 * and to no chapter that exists. It reads no chapter at all.
 */
async function startChapter(env: Env, { name, slug, lead }: NewChapter, origin: string) {
  const directory = openDirectory(env);
  const [id, now] = [crypto.randomUUID(), clock.now()];
  const store = chapterStore(env, id);
  if (!(await store.start(lead, now))) throw new Error('A new chapter’s store held something.');
  try {
    await directory.batch([
      directory.insert(chapters).values({ id, slug, name, createdAt: now }),
      ...(await invitationTo(env, lead, id, origin, now)),
    ]);
  } catch (error) {
    await store.abandon();
    const taken = await directory.select().from(chapters).where(eq(chapters.slug, slug)).get();
    if (!taken) throw error;
    return 'taken' satisfies ChapterRefusal;
  }
  return undefined;
}

/** A browser says which page a request that changes something comes from. A command names none. */
const fromNoPage = createMiddleware(async (c, next) => {
  if (c.req.header('Origin') !== undefined) return c.body(null, 403);
  await next();
});

/**
 * What the person who runs the app may do, with a command: start a chapter. Mounted at
 * `/api/operator`.
 *
 * The command runs as nobody. It holds the operator's token, a secret of the machine that is in no
 * file of the repository, and that is all this route takes: no cookie and no session, and nothing
 * from a page, the app's own included. The token opens this route and no other. The answer holds
 * nothing: no id, no link, no token. The invitation goes to the lead's email alone, so whoever ran
 * the command is no member of the chapter and holds nothing that opens it.
 *
 * It answers in the local app only, where an invitation is a row of the outbox (question Q49).
 */
export const operator = new Hono<{ Bindings: Env }>()
  .use(servedIn('local'), holderOf('OPERATOR_TOKEN'), fromNoPage)
  .post('/chapters', async (c) => {
    const asked = newChapterSchema.safeParse(await c.req.json().catch(() => undefined));
    const refused = asked.success
      ? await startChapter(c.env, asked.data, new URL(c.req.url).origin)
      : refusalOf(asked.error);
    if (asked.success && !refused) return c.body(null, 201);
    return refused ? c.json({ refused }, asked.success ? 409 : 400) : c.body(null, 400);
  });
