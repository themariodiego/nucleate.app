import {
  addToTeamSchema,
  coordinatorSchema,
  idInChapterSchema,
  joinAnswerSchema,
  newTeamSchema,
  type Teams,
} from '@nucleate/shared';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/chapter-store';
import type { TeamChange } from '../chapter/teams';
import { clock } from '../clock';
import type { InChapter } from './api';

/** The body of a request, read by its schema: nothing at all when it cannot be used. */
async function bodyOf<Body>(
  c: Context<InChapter>,
  schema: { safeParse: (body: unknown) => { success: true; data: Body } | { success: false } },
) {
  const read = schema.safeParse(await c.req.json().catch(() => undefined));
  return read.success ? read.data : undefined;
}

/** Whether the team and the member a change names, from the address or the body, have an id's form. */
const namesIds = (asked: TeamChange) =>
  [asked.kind !== 'start' && asked.team, 'member' in asked && asked.member].every(
    (named) => named === false || idInChapterSchema.safeParse(named).success,
  );

/**
 * Asks the chapter's store for a change and answers as it did: the teams as they are now; 403 for
 * a member who may not; 404 for a team that is not there; 409 with the reason for anything else
 * it refused. An unusable body, or a team or member named in no id's form, is 400, before any
 * store is asked.
 */
async function change(c: Context<InChapter>, asked: TeamChange | undefined) {
  if (!asked || !namesIds(asked)) return c.body(null, 400);
  const store = chapterStore(c.env, c.var.chapter.id);
  const answer = await store.changeTeams(c.var.userId, asked, clock.now());
  if (!answer) return c.body(null, 403);
  if (!('refused' in answer)) return c.json<Teams>(answer);
  return answer.refused === 'noTeam' ? c.notFound() : c.json(answer, 409);
}

/**
 * A chapter's teams (story 2.6), under `/api/c/:chapter/teams`, behind the session and the
 * membership check like every route of a chapter. Every member reads them; who may change what is
 * the store's to decide, by the one permissions function. A member is named by their id in this
 * chapter's store, which knows no other chapter's, so another chapter's member is nobody here.
 */
export const teams = new Hono<InChapter>()
  .get('/', async (c) => {
    const answer = await chapterStore(c.env, c.var.chapter.id).teamsFor(c.var.userId);
    return answer ? c.json<Teams>(answer) : c.notFound();
  })
  .post('/', async (c) => {
    const team = await bodyOf(c, newTeamSchema);
    return change(c, team && { kind: 'start', team });
  })
  .post('/:team/members', async (c) => {
    const added = await bodyOf(c, addToTeamSchema);
    return change(c, added && { kind: 'add', team: c.req.param('team'), ...added });
  })
  // A member's own id is how they leave a team; anybody else's is a lead's to remove.
  .delete('/:team/members/:member', (c) =>
    change(c, { kind: 'remove', team: c.req.param('team'), member: c.req.param('member') }),
  )
  .put('/:team/coordinator', async (c) => {
    const named = await bodyOf(c, coordinatorSchema);
    return change(c, named && { kind: 'coordinator', team: c.req.param('team'), ...named });
  })
  .post('/:team/requests', (c) => change(c, { kind: 'ask', team: c.req.param('team') }))
  .post('/:team/requests/:member', async (c) => {
    const answered = await bodyOf(c, joinAnswerSchema);
    const [team, member] = [c.req.param('team'), c.req.param('member')];
    return change(c, answered && { kind: 'answer', team, member, ...answered });
  });
