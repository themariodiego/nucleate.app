import {
  minutesPassSchema,
  signInRequestSchema,
  type ChapterList,
  type DemoPeople,
  type Outbox,
  type Roster,
} from '@nucleate/shared';
import { desc, eq, inArray, notInArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { bearerAuth } from 'hono/bearer-auth';
import { createMiddleware } from 'hono/factory';
import { fromOwnPage } from '../auth/own-page';
import { startSession } from '../auth/session';
import { chapterStore } from '../chapter/chapter-store';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import {
  chapters,
  connectorRecords,
  loginTokens,
  memberships,
  outbox,
  sessions,
  users,
} from '../directory/schema';
import { servedIn } from '../environment';
import { demoChapters } from './demo-data';
import { takeTheCode, typedTheCode } from './door-code';

/**
 * Wipes the directory and the demo chapters' stores, then loads Alpha and Beta again. Everything is
 * swapped in one step, and a demo person keeps their ids.
 *
 * In the local app a demo person keeps their session too, so a test that is signed in while
 * another resets the data notices nothing. Anywhere else, which is the preview, a reset ends every
 * session: none outlives a deploy. What does is a browser's proof that it typed the door's code
 * (door-code.ts), with which it goes in again.
 *
 * `forgetConnector` also ends everything the connector kept: registrations, approvals and tokens.
 * A deploy asks for it when it hands the door a new code (question Q38, answer A18).
 */
export async function resetDemoData(env: Env, now: Date, forgetConnector = false): Promise<void> {
  const directory = openDirectory(env);
  const people = demoChapters.flatMap((chapter) =>
    chapter.people.map(({ userId, email }) => ({ userId, email, chapterId: chapter.id })),
  );
  const demoUsers = people.map(({ userId }) => userId);
  const local = env.ENVIRONMENT === 'local';
  const sessionsToEnd = local ? notInArray(sessions.userId, demoUsers) : undefined;
  const linksToEnd = local ? notInArray(loginTokens.userId, demoUsers) : undefined;
  await directory.batch([
    // A batch is one transaction. Its foreign keys are checked at its end, so the sessions of demo
    // people can point at rows that are deleted and written again on the way.
    directory.run(sql`PRAGMA defer_foreign_keys = on`),
    directory.delete(sessions).where(sessionsToEnd),
    // A sign-in link that was asked for goes the way of a session.
    directory.delete(loginTokens).where(linksToEnd),
    ...(forgetConnector ? [directory.delete(connectorRecords)] : []),
    directory.delete(memberships),
    directory.delete(users),
    directory.delete(chapters),
    directory
      .insert(chapters)
      .values(demoChapters.map(({ id, slug, name }) => ({ id, slug, name, createdAt: now }))),
    directory
      .insert(users)
      .values(people.map(({ userId, email }) => ({ id: userId, email, createdAt: now }))),
    directory
      .insert(memberships)
      .values(people.map(({ userId, chapterId }) => ({ userId, chapterId, createdAt: now }))),
  ]);
  for (const chapter of demoChapters) {
    const rows = chapter.people.map(({ userId, name, role }) => ({
      id: `member-${userId}`,
      userId,
      name,
      role,
      createdAt: now,
    }));
    await chapterStore(env, chapter.id).replaceMembers(rows);
  }
}

/** Lists the chapters from the directory alone. No chapter's store is reached. */
export async function listChapters(env: Env): Promise<ChapterList> {
  return openDirectory(env)
    .select({ slug: chapters.slug, name: chapters.name })
    .from(chapters)
    .orderBy(chapters.slug);
}

/** Reads one chapter's people from that chapter's store, and from no other. */
export async function readRoster(env: Env, slug: string): Promise<Roster | undefined> {
  const directory = openDirectory(env);
  const chapter = await directory.select().from(chapters).where(eq(chapters.slug, slug)).get();
  if (!chapter) return undefined;
  const people = await chapterStore(env, chapter.id).listMembers();
  return {
    slug: chapter.slug,
    name: chapter.name,
    members: people.map((person) => ({ name: person.name, role: person.role })),
  };
}

interface Demo {
  Bindings: Env;
}

/** A seed token is 32 random bytes as 64 hex digits. Nothing limits guesses, so nothing shorter than half of that opens anything. */
const shortestSeedToken = 32;

/** Lets through the holder of the seed token alone: 401 without it, and 404 where no real token is set. */
const withSeedToken = createMiddleware<Demo>(async (c, next) => {
  const token = c.env.SEED_TOKEN;
  if (!token || token.length < shortestSeedToken) return c.notFound();
  return bearerAuth<Demo>({ token })(c, next);
});

/**
 * The one exception to "each chapter on its own" (docs/ARCHITECTURE.md, section 4; question Q26):
 * these routes touch chapter data without a membership check. They are in a build for the local
 * app and the preview only, and answer only in the environments each names, where no real member
 * can be. What can change or list data asks for the seed token: the reset, which is the only route
 * that reaches more than one chapter, and the two that read, which the preview does not have. The
 * demo door asks for none. Behind it is nothing but the demo data, and it opens for demo people only:
 * to anybody in the local app, and on the preview to a browser that has typed the door's code once.
 */
export const demo = new Hono<Demo>()
  .use(servedIn('local', 'preview'))
  .post('/reset', withSeedToken, async (c) => {
    await resetDemoData(c.env, clock.now(), c.req.query('connector') === 'forget');
    return c.body(null, 204);
  })
  // Who the demo door opens for, from the demo data itself: no store is asked, and the directory
  // only for the proof of a browser that typed the door's code, where the door has one.
  .get('/people', typedTheCode, (c) =>
    c.json<DemoPeople>(
      demoChapters.map(({ slug, name, people }) => ({
        slug,
        name,
        people: people.map(({ person, name, role }) => ({ person, name, role })),
      })),
    ),
  )
  .post('/code', fromOwnPage, takeTheCode)
  // The demo door: a session for a demo person, such as `alpha.lead`, with no password and no email.
  // It ends in the one way to be signed in, and opens for nobody who is not in the demo data. Outside
  // the local app it opens only for a browser that has typed the door's code (door-code.ts).
  .post('/session/:person', fromOwnPage, typedTheCode, async (c) => {
    const userId = `demo-${c.req.param('person')}`;
    const isDemoPerson = demoChapters.some(({ people }) =>
      people.some((person) => person.userId === userId),
    );
    const directory = openDirectory(c.env);
    const loaded = await directory.select().from(users).where(eq(users.id, userId)).get();
    if (!isDemoPerson || !loaded) return c.notFound();
    await startSession(c, userId);
    return c.body(null, 204);
  })
  // What the outbox holds for one address, newest first: how a test reads a sign-in link, since no
  // email leaves the machine. It reads the directory alone.
  .get('/outbox', servedIn('local'), withSeedToken, async (c) => {
    const asked = signInRequestSchema.safeParse({ email: c.req.query('to') });
    if (!asked.success) return c.body(null, 400);
    return c.json<Outbox>(
      await openDirectory(c.env)
        .select({ to: outbox.to, link: outbox.link })
        .from(outbox)
        .where(eq(outbox.to, asked.data.email))
        .orderBy(desc(outbox.createdAt)),
    );
  })
  // Lets time pass for the sign-in links of one person, and for nothing else: a browser test of a
  // link's fifteen minutes cannot wait for them, and the server's clock is every test's.
  .post('/minutes-pass', servedIn('local'), withSeedToken, async (c) => {
    const asked = minutesPassSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    const { email, minutes } = asked.data;
    const directory = openDirectory(c.env);
    const theirs = directory.select({ id: users.id }).from(users).where(eq(users.email, email));
    await directory
      .update(loginTokens)
      .set({ expiresAt: sql`${loginTokens.expiresAt} - ${minutes * 60_000}` })
      .where(inArray(loginTokens.userId, theirs));
    return c.body(null, 204);
  })
  .get('/chapters', servedIn('local'), withSeedToken, async (c) =>
    c.json(await listChapters(c.env)),
  )
  .get('/chapters/:slug/roster', servedIn('local'), withSeedToken, async (c) => {
    const roster = await readRoster(c.env, c.req.param('slug'));
    return roster ? c.json(roster) : c.notFound();
  });
