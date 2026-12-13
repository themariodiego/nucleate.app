import {
  daysPassSchema,
  minutesPassSchema,
  signInRequestSchema,
  type ChapterList,
  type DemoInbox,
  type DemoPeople,
  type Outbox,
  type Roster,
} from '@nucleate/shared';
import { sessionMinutesPassSchema } from '@nucleate/shared/focus';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { inChapter, type InChapter } from '../api/api';
import { holderOf } from '../auth/machine-token';
import { fromOwnPage } from '../auth/own-page';
import { signedIn, startSession } from '../auth/session';
import { linkLifetime } from '../auth/sign-in';
import { chapterStore, storeWithoutMembership } from '../chapter/doors';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import {
  chapters,
  connectorRecords,
  invitations,
  loginTokens,
  memberships,
  outbox,
  mailReceipts,
  mailPreferenceIntents,
  rateLimits,
  sessions,
  users,
} from '../directory/schema';
import { servedIn } from '../environment';
import { demoPublications, demoSchedule, demoChapters } from './demo-data';
import { takeTheCode, typedTheCode } from './door-code';
import { readInbox } from './inbox';

const demoIds = demoChapters.map(({ id }) => id);

/**
 * Loads Alpha and Beta again, in the directory and in their two stores. Everything is swapped in
 * one step, and a demo person keeps their ids.
 *
 * In the local app it replaces the demo chapters, their people and the invitations into them, and
 * leaves the rest: a chapter
 * that `pnpm chapter:create` made stays as it is, with its people, invitations and sessions, and a
 * demo person keeps their session, so a test that is signed in while another resets the data
 * notices nothing. Anywhere else, which is the preview, it empties the directory first: every
 * chapter, person, invitation, session and sign-in link, and every email of the demo inbox with
 * the link it carries (answer A20). So the preview holds the demo chapters only, and no session
 * and no email outlives a deploy. The local app's outbox is left to the tests that read it. What does is a browser's proof that it typed the door's
 * code (door-code.ts), with which it goes in again.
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
  /** In the local app only the demo data's rows go. Anywhere else every row does. */
  const ofTheDemo = <Rows>(rows: Rows) => (env.ENVIRONMENT === 'local' ? rows : undefined);
  const everything = [sessions, loginTokens, outbox].map((table) => directory.delete(table));
  await directory.batch([
    // A batch is one transaction. Its foreign keys are checked at its end, so the sessions of demo
    // people can point at rows that are deleted and written again on the way.
    directory.run(sql`PRAGMA defer_foreign_keys = on`),
    ...(ofTheDemo([]) ?? everything),
    // A local reset keeps authentication mail and other chapters' mail. Old demo deliveries
    // must leave together with their receipts so replaying the same demo week has a clean id.
    directory
      .delete(outbox)
      .where(
        inArray(
          outbox.id,
          directory
            .select({ id: mailReceipts.id })
            .from(mailReceipts)
            .where(inArray(mailReceipts.chapterId, demoIds)),
        ),
      ),
    directory.delete(mailReceipts).where(ofTheDemo(inArray(mailReceipts.chapterId, demoIds))),
    directory
      .delete(mailPreferenceIntents)
      .where(ofTheDemo(inArray(mailPreferenceIntents.chapterId, demoIds))),
    directory.delete(rateLimits),
    ...(forgetConnector ? [directory.delete(connectorRecords)] : []),
    directory.delete(invitations).where(ofTheDemo(inArray(invitations.chapterId, demoIds))),
    directory.delete(memberships).where(ofTheDemo(inArray(memberships.chapterId, demoIds))),
    directory.delete(users).where(ofTheDemo(inArray(users.id, demoUsers))),
    directory.delete(chapters).where(ofTheDemo(inArray(chapters.id, demoIds))),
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
    const rows = chapter.people.map(({ userId, name, email, role }) => ({
      id: `member-${userId}`,
      userId,
      name,
      email,
      role,
      createdAt: new Date(now.getTime() - 7 * 86_400_000),
    }));
    const store = storeWithoutMembership(env, chapter.id);
    const news = demoPublications(chapter.slug, now);
    const loaded = await store.loadDemo(
      rows,
      now,
      chapter.teams,
      chapter.task,
      news,
      chapter.finished,
      { ...chapter.playbook, createdAt: now },
      demoSchedule(chapter.slug, now, news),
    );
    if (!loaded) throw new Error('A demo chapter’s store holds what is not demo data.');
  }
}

/** Lists the demo chapters from the directory alone. No chapter's store is reached. */
export async function listChapters(env: Env): Promise<ChapterList> {
  return openDirectory(env)
    .select({ slug: chapters.slug, name: chapters.name })
    .from(chapters)
    .where(inArray(chapters.id, demoIds))
    .orderBy(chapters.slug);
}

/** Reads one demo chapter's people from that chapter's store, and from no other. No other chapter has a roster here. */
export async function readRoster(env: Env, slug: string): Promise<Roster | undefined> {
  const demoChapter = and(eq(chapters.slug, slug), inArray(chapters.id, demoIds));
  const chapter = await openDirectory(env).select().from(chapters).where(demoChapter).get();
  if (!chapter) return undefined;
  const people = await storeWithoutMembership(env, chapter.id).listMembers();
  return {
    slug: chapter.slug,
    name: chapter.name,
    members: people.map((person) => ({ name: person.name, role: person.role })),
  };
}

interface Demo {
  Bindings: Env;
}

const withSeedToken = holderOf('SEED_TOKEN');

/**
 * Lets days pass in one chapter (story 3.7), for a browser test that cannot wait a week for a nudge:
 * everything the chapter's store holds grows older by so many days, and the nudges due by now are
 * written. Behind the one membership check and the members' door like every route of a chapter:
 * the caller is signed in as a member of the chapter named, and the store opens for that chapter
 * alone. And behind the local app's own door: it answers in the local app only, to the holder of
 * the seed token, and the store refuses anywhere else whatever route led to it.
 */
const ofAChapter = new Hono<InChapter>()
  .use(signedIn, inChapter)
  .post('/crew-workshop', async (c) => {
    const made = await chapterStore(c.env, c.var.chapter).crewWorkshop(c.var.userId, clock.now());
    return c.body(null, made ? 201 : 403);
  })
  .post('/sample-publications', async (c) => {
    const created = await chapterStore(c.env, c.var.chapter).samplePublications(c.var.userId);
    return c.body(null, created ? 201 : 403);
  })
  .post('/sample-event', async (c) => {
    const phase = c.req.query('phase');
    if (
      phase !== undefined &&
      phase !== 'day' &&
      phase !== 'closing' &&
      phase !== 'ended' &&
      phase !== 'later'
    )
      return c.body(null, 400);
    const created = await chapterStore(c.env, c.var.chapter).sampleEvent(c.var.userId, phase);
    return c.body(null, created ? 201 : 403);
  })
  .post('/days-pass', async (c) => {
    const asked = daysPassSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const passed = await store.daysPass(c.var.userId, asked.data.days, clock.now());
    return passed ? c.body(null, 204) : c.body(null, 403);
  })
  // Lets minutes pass for the caller's own focus session (story 7.1), and for nothing else: a
  // browser test of a session's fifty minutes or its four hours cannot wait for them.
  .post('/session-minutes-pass', async (c) => {
    const asked = sessionMinutesPassSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const passed = await store.sessionMinutesPass(c.var.userId, asked.data.minutes);
    return passed ? c.body(null, 204) : c.notFound();
  })
  .post('/mail-at', async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    if (!body || typeof body !== 'object' || !('at' in body) || typeof body.at !== 'string')
      return c.body(null, 400);
    const at = new Date(body.at);
    if (!Number.isFinite(at.getTime())) return c.body(null, 400);
    const ran = await chapterStore(c.env, c.var.chapter).mailAt(c.var.userId, at);
    return c.body(null, ran ? 204 : 403);
  });

/**
 * The one exception to "each chapter on its own" (docs/ARCHITECTURE.md, section 4; question Q26):
 * these routes touch chapter data without a membership check, and only the demo chapters': a
 * chapter that is not demo data is not reset, listed or read here. They are in a build for the
 * local app and the preview only, and answer only in the environments each names. What can change
 * or list data asks for the seed token: the reset, which is the only route that reaches more than
 * one chapter, and the two that read, which the preview does not have. The
 * demo door asks for none. Behind it is nothing but the demo data, and it opens for demo people only:
 * to anybody in the local app, and on the preview to a browser that has typed the door's code once.
 * The demo inbox stands behind the same code, and touches no chapter's data.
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
  // The demo inbox (answer A20): what would have been sent to demo addresses, with the links, for
  // as long as a sign-in link works. On the preview it is the one way to read a link, and it asks
  // for the door's code like the door itself. It reads the directory alone, and no chapter's store.
  .get('/inbox', typedTheCode, async (c) =>
    c.json<DemoInbox>(await readInbox(c.env, new Date(clock.now().getTime() - linkLifetime))),
  )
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
  // Lets time pass for the sign-in links of one person and the invitations to their address, and
  // for nothing else: a browser test of a link's fifteen minutes or an invitation's fourteen days
  // cannot wait for them, and the server's clock is every test's.
  .post('/minutes-pass', servedIn('local'), withSeedToken, async (c) => {
    const asked = minutesPassSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    const { email, minutes } = asked.data;
    const directory = openDirectory(c.env);
    const theirs = directory.select({ id: users.id }).from(users).where(eq(users.email, email));
    await directory.batch([
      directory
        .update(loginTokens)
        .set({ expiresAt: sql`${loginTokens.expiresAt} - ${minutes * 60_000}` })
        .where(inArray(loginTokens.userId, theirs)),
      directory
        .update(invitations)
        .set({ expiresAt: sql`${invitations.expiresAt} - ${minutes * 60_000}` })
        .where(eq(invitations.email, email)),
    ]);
    return c.body(null, 204);
  })
  .use('/c/*', servedIn('local'), withSeedToken)
  .route('/c/:chapter', ofAChapter)
  .get('/chapters', servedIn('local'), withSeedToken, async (c) =>
    c.json(await listChapters(c.env)),
  )
  .get('/chapters/:slug/roster', servedIn('local'), withSeedToken, async (c) => {
    const roster = await readRoster(c.env, c.req.param('slug'));
    return roster ? c.json(roster) : c.notFound();
  });
