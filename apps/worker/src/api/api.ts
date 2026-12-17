import { checklistChange, type ChapterContents, type Session } from '@nucleate/shared';
import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { clock } from '../clock';
import { endSession, signedIn } from '../auth/session';
import { unsubscribe } from '../auth/unsubscribe';
import { invitation } from '../auth/invitation';
import { signIn } from '../auth/sign-in';
import { chapterStore } from '../chapter/doors';
import { consent } from '../connector/consent';
import { connectionDates } from '../connector/records';
import { chaptersOf, type OwnChapter } from '../directory/memberships';
import { reviews, drafts } from './event-planning';
import { events } from './events';
import { focus } from './focus';
import { goals } from './goals';
import { health } from './health';
import { home } from './home';
import { imports } from './imports';
import { proposals } from './proposals';
import { feed } from './feed';
import { invitations } from './invitations';
import { live } from './live';
import { notifications } from './notifications';
import { oneOnOnes } from './one-on-ones';
import { partners } from './partners';
import { people } from './people';
import { playbooks } from './playbooks';
import { privacyData } from './privacy-data';
import { profiles } from './profiles';
import { search } from './search';
import { settings } from './settings';
import { slack } from './slack';
import { tasks } from './tasks';
import { teams } from './teams';
import { templates } from './templates';
import { perks } from './perks';
import { opportunities } from './opportunities';
import { feedback } from './feedback';
import { fileLinks } from './file-links';
import { rank } from './rank';
import { record } from './record';
import { releases } from './releases';
import { xp } from './xp';

/** What a route under `/api/c/:chapter` is handed: who is signed in, and the chapter, confirmed as theirs. */
export interface InChapter {
  Bindings: Env;
  Variables: { userId: string; chapter: OwnChapter };
}

/**
 * Every route under `/api/c/:chapter` passes through here, after `signedIn`. The chapter is looked
 * for among the person's own chapters and nowhere else. So a chapter they are not in and a chapter
 * that does not exist get the same 404, and a handler is only ever handed a chapter that the
 * directory has confirmed for this person: the one id it may open a store with.
 */
export const inChapter = createMiddleware<InChapter>(async (c, next) => {
  const mine = await chaptersOf(c.env, c.var.userId);
  const chapter = mine.find(({ slug }) => slug === c.req.param('chapter'));
  if (!chapter) return c.notFound();
  c.set('chapter', chapter);
  await next();
});

async function onboarding(c: Context<InChapter>, guide?: string) {
  const store = chapterStore(c.env, c.var.chapter);
  const expected = c.req.header('X-Expected-Member');
  const steps = await store.onboardingFor(c.var.userId, expected);
  if (guide && !steps?.some((step) => !step.done && step.playbookId === guide)) return steps;
  if (steps?.some((step) => step.kind === 'claude' && !step.done)) {
    const [connection] = await connectionDates(c.env, c.var.chapter.id, c.var.userId);
    if (connection) {
      await store.connected(c.var.userId, new Date(connection.at));
      return store.onboardingFor(c.var.userId, expected);
    }
  }
  return steps;
}

const chapter = new Hono<InChapter>()
  .use(signedIn, inChapter)
  // The original contents summary also serves clients that only need titles.
  .get('/contents', async (c) => {
    const contents = await chapterStore(c.env, c.var.chapter).contentsFor(c.var.userId);
    return contents ? c.json<ChapterContents>(contents) : c.notFound();
  })
  .get('/onboarding', async (c) => {
    const steps = await onboarding(c);
    if (steps === null) return c.body(null, 412);
    return steps ? c.json(steps) : c.notFound();
  })
  .get('/onboarding/manage', async (c) => {
    const report = await chapterStore(c.env, c.var.chapter).manageOnboarding(
      c.var.userId,
      clock.now(),
    );
    return report ? c.json(report) : c.body(null, 403);
  })
  .patch('/onboarding/manage', async (c) => {
    const change = checklistChange.safeParse(await c.req.json().catch(() => undefined));
    if (!change.success) return c.body(null, 400);
    const report = await chapterStore(c.env, c.var.chapter).manageOnboarding(
      c.var.userId,
      clock.now(),
      change.data,
    );
    if (!report) return c.body(null, 403);
    return report === 'missing' ? c.notFound() : c.json(report);
  })
  .put('/onboarding/steps/:id/done', async (c) => {
    const done = await chapterStore(c.env, c.var.chapter).tickCustom(
      c.var.userId,
      c.req.param('id'),
      c.req.header('X-Expected-Member'),
    );
    if (done === 'member-changed') return c.body(null, 412);
    return done ? c.body(null, 204) : c.notFound();
  })
  .post('/playbooks/:id/read', async (c) => {
    // A verified legacy connection can be the member's fifth step even if they never opened Home.
    const steps = await onboarding(c, c.req.param('id'));
    if (steps === null) return c.body(null, 412);
    if (!steps) return c.notFound();
    const read = await chapterStore(c.env, c.var.chapter).readPlaybook(
      c.var.userId,
      c.req.param('id'),
      c.req.header('X-Expected-Member'),
    );
    if (read === null) return c.body(null, 412);
    return read ? c.body(null, 204) : c.notFound();
  })
  .route('/playbooks', playbooks)
  .route('/', profiles)
  .route('/', privacyData)
  .route('/', people)
  .route('/', xp)
  .route('/', rank)
  .route('/', perks)
  .route('/', record)
  .route('/', opportunities)
  .route('/', feedback)
  .route('/', fileLinks)
  .route('/connector', consent)
  .route('/events', events)
  .route('/proposal-reviews', reviews)
  .route('/event-drafts', drafts)
  .route('/proposals', proposals)
  .route('/sessions', focus)
  .route('/feed', feed)
  .route('/invitations', invitations)
  .route('/live', live)
  .route('/notifications', notifications)
  .route('/one-on-ones', oneOnOnes)
  .route('/partners', partners)
  .route('/releases', releases)
  .route('/search', search)
  .route('/settings', settings)
  .route('/slack', slack)
  .route('/tasks', tasks)
  .route('/goals', goals)
  .route('/health', health)
  .route('/home', home)
  .route('/imports', imports)
  .route('/teams', teams)
  .route('/templates', templates);

/** What a browser asks the app. Mounted at `/api`. */
export const api = new Hono<{ Bindings: Env }>()
  .get('/session', signedIn, async (c) => {
    const mine = await chaptersOf(c.env, c.var.userId);
    return c.json<Session>({ chapters: mine.map(({ slug, name }) => ({ slug, name })) });
  })
  .delete('/session', async (c) => {
    await endSession(c);
    return c.body(null, 204);
  })
  .route('/unsubscribe', unsubscribe)
  .route('/sign-in', signIn)
  .route('/invitation', invitation)
  .route('/c/:chapter', chapter);
