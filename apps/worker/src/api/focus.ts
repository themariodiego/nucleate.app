import { endFocusSchema, focusGoalSchema, startFocusSchema } from '@nucleate/shared/focus';
import { Hono, type Context } from 'hono';
import { chapterStore } from '../chapter/doors';
import type { FocusAnswer } from '../chapter/focus';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

/**
 * What a route of a member's focus answers with: 412 to a tab that was opened as another member,
 * 404 where the store has nothing for the asker, 409 with the focus as it stands for a change its
 * state does not allow, and otherwise the focus after the change.
 */
function answered(
  c: Context<InChapter>,
  answer: FocusAnswer | 'member-changed' | undefined,
  done: 200 | 201 = 200,
) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (!answer) return c.notFound();
  return 'refused' in answer ? c.json(answer.refused, 409) : c.json(answer, done);
}

const expected = (c: Context<InChapter>) => c.req.header('X-Expected-Member');

/**
 * A member's own focus sessions (story 7.1). Who asks is the session's person and nobody a
 * request names: each route but one reads and changes the asker's own session alone.
 */
export const focus = new Hono<InChapter>()
  .get('/', async (c) =>
    answered(c, await chapterStore(c.env, c.var.chapter).focusFor(c.var.userId, expected(c))),
  )
  // Who else is working now (story 7.3): the one route here that tells of anybody but the asker,
  // and only who and on what. The store leaves out whoever chose to be hidden.
  .get('/working', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    const working = await store.workingNow(c.var.userId, expected(c));
    if (working === 'member-changed') return c.body(null, 412);
    return working ? c.json({ working }) : c.notFound();
  })
  // The asker's own week and goal (story 7.4). No address here names a member: nobody is told
  // another's focus time, goal or week, whatever their role.
  .get('/week', async (c) => {
    const week = await chapterStore(c.env, c.var.chapter).weekFor(c.var.userId, expected(c));
    if (week === 'member-changed') return c.body(null, 412);
    return week ? c.json(week) : c.notFound();
  })
  .put('/goal', async (c) => {
    const input = await bodyOf(c, focusGoalSchema);
    if (!input) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const week = await store.setFocusGoal(c.var.userId, input.hours, expected(c));
    if (week === 'member-changed') return c.body(null, 412);
    return week ? c.json(week) : c.notFound();
  })
  .post('/', async (c) => {
    const input = await bodyOf(c, startFocusSchema);
    if (!input) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return answered(c, await store.startFocus(c.var.userId, input, expected(c)), 201);
  })
  .post('/:id/pause', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    return answered(c, await store.moveFocus(c.var.userId, id, 'pause', expected(c)));
  })
  .post('/:id/resume', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const store = chapterStore(c.env, c.var.chapter);
    return answered(c, await store.moveFocus(c.var.userId, id, 'resume', expected(c)));
  })
  .post('/:id/end', async (c) => {
    const id = idIn(c);
    if (!id) return c.notFound();
    const input = await bodyOf(c, endFocusSchema);
    if (!input) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return answered(c, await store.endFocus(c.var.userId, id, input, expected(c)));
  });
