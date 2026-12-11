import {
  linkGoalTaskSchema,
  newGoalSchema,
  updateGoalSchema,
  type GoalRefusal,
  type Goals,
} from '@nucleate/shared/goals';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

type Answer = Goals | { refused: GoalRefusal } | 'member-changed' | undefined;

/**
 * Season goals (story 9.2), mounted at `/api/c/:chapter/goals` behind the session and membership
 * checks and bound to the expected member header (412 otherwise). Every route answers with the
 * updated goals payload for the asking member, or 404 when the goal/task does not exist for them,
 * or 409 when creating a fourth goal in the season (`limit`) or reusing an id with other words
 * (`changed`).
 */
export const goals = new Hono<InChapter>()
  .get('/', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.goalsFor(c.var.userId, c.req.header('X-Expected-Member')));
  })
  .post('/', async (c) => {
    const asked = await bodyOf(c, newGoalSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.createGoal(c.var.userId, asked, c.req.header('X-Expected-Member')));
  })
  .patch('/:id', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const asked = await bodyOf(c, updateGoalSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.updateGoal(c.var.userId, id, asked, c.req.header('X-Expected-Member')),
    );
  })
  .delete('/:id', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.deleteGoal(c.var.userId, id, c.req.header('X-Expected-Member')));
  })
  .post('/:id/tasks', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const asked = await bodyOf(c, linkGoalTaskSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.linkGoalTask(c.var.userId, id, asked.taskId, c.req.header('X-Expected-Member')),
    );
  })
  .delete('/:id/tasks/:task', async (c) => {
    const id = idIn(c);
    const taskId = idIn(c, 'task');
    if (!id || !taskId) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.unlinkGoalTask(c.var.userId, id, taskId, c.req.header('X-Expected-Member')),
    );
  });

function told(c: Context<InChapter>, answer: Answer) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (!answer) return c.body(null, 404);
  return c.json(answer, 'refused' in answer ? 409 : 200);
}
