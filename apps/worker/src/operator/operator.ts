import {
  newChapterSchema,
  refusalOf,
  type ChapterRefusal,
  type ChapterRefused,
  type NewChapter,
} from '@nucleate/shared';
import { homeCurrencyOf } from '@nucleate/shared/home-currency';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { invitationTo } from '../auth/invitation';
import { holderOf } from '../auth/machine-token';
import { storeWithoutMembership } from '../chapter/doors';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { demoChapters } from '../demo/demo-data';
import { chapters } from '../directory/schema';
import { servedIn } from '../environment';

/**
 * Starts a chapter and invites its first lead. Nothing that anybody can reach is left half-made:
 * the chapter's store is written first, and then, in one step, everything that makes the chapter
 * exist: its row in the directory, the invitation, and the email, which is the one thing that
 * could not be taken back. If that step fails, as it does when the short name is another
 * chapter's, the store is taken back. Two things are left all the same: each refusal of a taken
 * short name has made a store and emptied it again, and a Worker that stops between the store
 * and the directory leaves a store that no chapter leads to, with the lead's email in it.
 *
 * The chapter's id is made here, at random, and is never something the request named; a store
 * that holds anything refuses to be started. So this can write to a chapter once, as it is made,
 * and to no chapter that exists. It reads no chapter at all.
 *
 * The chapter starts in the `currency` of its home country (answer A50). The country is said for
 * that and kept nowhere: what the chapter keeps is the currency, in its settings, where a lead
 * can change it.
 */
async function startChapter(
  env: Env,
  { name, slug, lead }: NewChapter,
  currency: string,
  origin: string,
) {
  const directory = openDirectory(env);
  const [id, now] = [crypto.randomUUID(), clock.now()];
  const store = storeWithoutMembership(env, id);
  const started = await store.start(lead, { name, currency }, now);
  if (!started) throw new Error('A new chapter’s store held something.');
  try {
    await directory.batch([
      directory.insert(chapters).values({ id, slug, name, createdAt: now }),
      ...(await invitationTo(
        env,
        { email: lead, chapterId: id, invitationId: started },
        origin,
        now,
      )),
    ]);
  } catch (error) {
    await store.abandon(started);
    const taken = await directory.select().from(chapters).where(eq(chapters.slug, slug)).get();
    if (!taken) throw error;
    return 'taken' satisfies ChapterRefusal;
  }
  return undefined;
}

/**
 * Whether a short name or a lead's email is the demo data's. Where the demo data can be loaded, a
 * chapter takes neither: a reset writes those names and could not, and the demo door would open
 * into a chapter that a demo person had been invited to lead.
 */
const ofTheDemo = ({ slug, lead }: NewChapter) =>
  demoChapters.some(
    (demo) => demo.slug === slug || demo.people.some(({ email }) => email === lead),
  );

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
 * nothing: no id, no link, no token. Whoever ran the command is no member of the chapter, the
 * token opens nothing of it, and the invitation, which goes to the lead's email, is the only way
 * in.
 *
 * It answers in the local app only, where an invitation is a row of the outbox (question Q49).
 * The preview has an outbox too, its demo inbox, but holds the demo chapters and no other. In the
 * local app the outbox stands in for the lead's mailbox, and whoever is at the keyboard can read it:
 * that the person who ran the command never sees the invitation is true of a real email only
 * (question Q50).
 */
export const operator = new Hono<{ Bindings: Env }>()
  .use(servedIn('local'), holderOf('OPERATOR_TOKEN'), fromNoPage)
  .post('/chapters', async (c) => {
    const asked = newChapterSchema.safeParse(await c.req.json().catch(() => undefined));
    const refuse = (refused: ChapterRefusal | undefined, status: 400 | 409 = 400) =>
      refused ? c.json<ChapterRefused>({ refused }, status) : c.body(null, status);
    if (!asked.success) return refuse(refusalOf(asked.error));
    // Two letters that are no country, or a country with no currency, start no chapter either.
    const currency = homeCurrencyOf(asked.data.country);
    if (!currency) return refuse('country');
    // The switch is the build's: where the demo routes are left out, so are the demo data's names.
    if (__LOCAL_OR_PREVIEW__ && ofTheDemo(asked.data)) return refuse('demo');
    const taken = await startChapter(c.env, asked.data, currency, new URL(c.req.url).origin);
    return taken ? refuse(taken, 409) : c.body(null, 201);
  });
