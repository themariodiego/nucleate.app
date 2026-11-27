import {
  assignSchema,
  giveBackSchema,
  idInChapterSchema,
  newTaskSchema,
  sendBackSchema,
  submitSchema,
  taskChangeSchema,
  type Task,
  type Tasks,
} from '@nucleate/shared';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { TaskAnswer } from '../chapter/tasks';
import { clock } from '../clock';
import type { InChapter } from './api';
import { bodyOf } from './body';

/**
 * Answers as the chapter's store did: the task as it is now (`made` is 201 for a new one); 403
 * for a member who may not; 404 for a task that is not there; 409 with the reason for anything
 * else it refused.
 */
function answered(c: Context<InChapter>, answer: TaskAnswer, made: 200 | 201) {
  if (!answer) return c.body(null, 403);
  if (!('refused' in answer)) return c.json<Task>(answer, made);
  return answer.refused === 'noTask' ? c.notFound() : c.json(answer, 409);
}

/** A task's id as it stands in an address, or nothing for one that is no id of this chapter's shape. */
const idIn = (c: Context<InChapter>) => {
  const id = c.req.param('id');
  return idInChapterSchema.safeParse(id).success ? id : undefined;
};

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
 * work. Each answers the task as it stands, or 409 with why not.
 */
export const tasks = new Hono<InChapter>()
  .get('/', async (c) => {
    const answer = await chapterStore(c.env, c.var.chapter).tasksFor(c.var.userId);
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
    if (!id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return answered(c, await store.claimTask(c.var.userId, id, clock.now()), 200);
  })
  .post('/:id/give-back', async (c) => {
    const [id, asked] = [idIn(c), await bodyOf(c, giveBackSchema)];
    if (!asked || !id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.giveBackTask(c.var.userId, id, asked.reason, clock.now());
    return answered(c, answer, 200);
  })
  .post('/:id/assign', async (c) => {
    const [id, asked] = [idIn(c), await bodyOf(c, assignSchema)];
    if (!asked || !id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const { member, reason } = asked;
    const answer = await store.assignTask(c.var.userId, id, member, reason, clock.now());
    return answered(c, answer, 200);
  })
  .post('/:id/submit', async (c) => {
    const [id, asked] = [idIn(c), await bodyOf(c, submitSchema)];
    if (!asked || !id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return answered(c, await store.submitTask(c.var.userId, id, asked, clock.now()), 200);
  })
  .post('/:id/approve', async (c) => {
    const id = idIn(c);
    if (!id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return answered(c, await store.approveTask(c.var.userId, id, clock.now()), 200);
  })
  .post('/:id/send-back', async (c) => {
    const [id, asked] = [idIn(c), await bodyOf(c, sendBackSchema)];
    if (!asked || !id) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.sendBackTask(c.var.userId, id, asked.comment, clock.now());
    return answered(c, answer, 200);
  });
