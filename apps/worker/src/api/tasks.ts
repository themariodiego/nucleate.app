import {
  assignSchema,
  commentSchema,
  giveBackSchema,
  newTaskSchema,
  sendBackSchema,
  submitSchema,
  taskChangeSchema,
  type Activity,
  type CommentEntry,
  type Task,
  type Tasks,
} from '@nucleate/shared';
import { Hono, type Context } from 'hono';
import type { CommentAnswer } from '../chapter/comments';
import { chapterStore } from '../chapter/doors';
import type { TaskAnswer } from '../chapter/tasks';
import { clock } from '../clock';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

/** Ensures browser claim requests cannot smuggle unexpected fields such as `viaClaude`. */
async function hasOnlyEmptyBody(c: Context<InChapter>): Promise<boolean> {
  const raw = await c.req.text();
  if (raw.trim() === '') return true;
  try {
    const parsed: unknown = JSON.parse(raw);
    return (
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed) &&
      Object.keys(parsed).length === 0
    );
  } catch {
    return false;
  }
}

/**
 * Answers as the chapter's store did: the task as it is now (`made` is 201 for a new one); 403
 * for a member who may not; 404 for a task that is not there; 409 with the reason for anything
 * else it refused.
 */
function answered(
  c: Context<InChapter>,
  answer: TaskAnswer | CommentAnswer | 'member-changed' | true | { refused: 'noTask' },
  made: 200 | 201,
) {
  if (!answer) return c.body(null, 403);
  if (answer === 'member-changed') return c.body(null, 412);
  // A deletion has nothing to answer with.
  if (answer === true) return c.body(null, 204);
  if (!('refused' in answer)) return c.json<Task | CommentEntry>(answer, made);
  return answer.refused === 'noTask' ? c.notFound() : c.json(answer, 409);
}

/**
 * A chapter's tasks (story 3.1), under `/api/c/:chapter/tasks`, behind the session and the
 * membership check like every route of a chapter. Every member reads the published ones and
 * suggests one; who may write a draft, publish and decide on a suggestion is the store's to say,
 * by the one permissions function. What is asked is read by its schema before any store is: a
 * task that would be published without saying what done looks like is 400, and nothing is kept.
 * The moves of a task on the board (stories 3.3 and 3.4) are each a route under the task: `claim`,
 * for every member; `give-back`, with a reason, for its holder; `assign`, with a member, for a
 * lead or coordinator; `submit`, with a note and at least one link, for its holder; and (story
 * 3.5) `approve` and `send-back`, with a comment, for its reviewer or a lead who did not do the
 * work. Each answers the task as it stands, or 409 with why not. A task's discussion (story 3.6):
 * every member reads its `activity`, what happened to it and the comments on it in order, and
 * writes a comment at `comments`; the author alone changes one at `comments/:comment`, and the
 * author or a lead deletes it there (answer A40).
 * A comment's mentions must be members here, else 409; a task off the board is 404 to all of these.
 * The nudges (story 3.7) have two answers for the holder alone, `still-on-it` and `snooze`, each
 * 403 for anybody else and 409 where no question stands or a snooze was had already.
 */
export const tasks = new Hono<InChapter>()
  .get('/', async (c) => {
    const answer = await chapterStore(c.env, c.var.chapter).tasksFor(
      c.var.userId,
      c.req.header('X-Expected-Member'),
    );
    if (answer === null) return c.body(null, 412);
    return answer ? c.json<Tasks>(answer) : c.notFound();
  })
  .post('/', async (c) => {
    const asked = await bodyOf(c, newTaskSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return answered(c, await store.startTask(c.var.userId, asked, clock.now()), 201);
  })
  .put('/:id', async (c) => {
    const [id, asked] = [idIn(c), await bodyOf(c, taskChangeSchema)];
    if (!asked || !id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return answered(c, await store.changeTask(c.var.userId, id, asked, clock.now()), 200);
  })
  .post('/:id/claim', async (c) => {
    const id = idIn(c);
    if (!id || !(await hasOnlyEmptyBody(c))) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return answered(
      c,
      await store.claimTask(c.var.userId, id, clock.now(), c.req.header('X-Expected-Member')),
      200,
    );
  })
  .post('/:id/give-back', async (c) => {
    const [id, asked] = [idIn(c), await bodyOf(c, giveBackSchema)];
    if (!asked || !id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.giveBackTask(
      c.var.userId,
      id,
      asked.reason,
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    return answered(c, answer, 200);
  })
  .post('/:id/assign', async (c) => {
    const [id, asked] = [idIn(c), await bodyOf(c, assignSchema)];
    if (!asked || !id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const { member, reason } = asked;
    const answer = await store.assignTask(
      c.var.userId,
      id,
      member,
      reason,
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    return answered(c, answer, 200);
  })
  .post('/:id/submit', async (c) => {
    const [id, asked] = [idIn(c), await bodyOf(c, submitSchema)];
    if (!asked || !id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.submitTask(
      c.var.userId,
      id,
      asked,
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    return answered(c, answer, 200);
  })
  .post('/:id/approve', async (c) => {
    const id = idIn(c);
    if (!id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return answered(
      c,
      await store.approveTask(c.var.userId, id, clock.now(), c.req.header('X-Expected-Member')),
      200,
    );
  })
  .post('/:id/send-back', async (c) => {
    const [id, asked] = [idIn(c), await bodyOf(c, sendBackSchema)];
    if (!asked || !id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.sendBackTask(
      c.var.userId,
      id,
      asked.comment,
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    return answered(c, answer, 200);
  })
  .post('/:id/still-on-it', async (c) => {
    const id = idIn(c);
    if (!id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return answered(
      c,
      await store.stillOnIt(c.var.userId, id, clock.now(), c.req.header('X-Expected-Member')),
      200,
    );
  })
  .post('/:id/snooze', async (c) => {
    const id = idIn(c);
    if (!id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return answered(
      c,
      await store.snoozeNudge(c.var.userId, id, clock.now(), c.req.header('X-Expected-Member')),
      200,
    );
  })
  .get('/:id/activity', async (c) => {
    const id = idIn(c);
    if (!id) return c.body(null, 400);
    const answer = await chapterStore(c.env, c.var.chapter).activityFor(
      c.var.userId,
      id,
      c.req.header('X-Expected-Member'),
    );
    if (answer === null) return c.body(null, 412);
    return answer && !('refused' in answer) ? c.json<Activity>(answer) : c.notFound();
  })
  .post('/:id/comments', async (c) => {
    const [id, asked] = [idIn(c), await bodyOf(c, commentSchema)];
    if (!asked || !id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return answered(
      c,
      await store.addComment(
        c.var.userId,
        id,
        asked.body,
        clock.now(),
        c.req.header('X-Expected-Member'),
      ),
      201,
    );
  })
  .put('/:id/comments/:comment', async (c) => {
    const [id, comment, asked] = [idIn(c), idIn(c, 'comment'), await bodyOf(c, commentSchema)];
    if (!asked || !id || !comment) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.changeComment(
      c.var.userId,
      id,
      comment,
      asked.body,
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    return answered(c, answer, 200);
  })
  .delete('/:id/comments/:comment', async (c) => {
    const [id, comment] = [idIn(c), idIn(c, 'comment')];
    if (!id || !comment) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.deleteComment(
      c.var.userId,
      id,
      comment,
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    return answered(c, answer, 200);
  });
