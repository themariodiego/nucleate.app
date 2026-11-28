import { newTemplateSchema, type Template } from '@nucleate/shared';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

/**
 * A chapter's templates (story 3.8), under `/api/c/:chapter/templates`, behind the session and the
 * membership check like every route of a chapter. They are read with the tasks (`GET …/tasks`
 * tells them to a member who may publish). `POST` keeps a task's words as a template, and `DELETE
 * …/templates/:id` takes one away; who may is the store's to say, by the one permissions
 * function (`publish-tasks`), and anybody else gets 403. What is asked is read by its schema before
 * any store is: words that are no template are 400; a team or a playbook that is none of this
 * chapter's, or a title the chapter has a template of already, is 409 with the reason, and
 * nothing is kept; a template that is not there is 404.
 */
export const templates = new Hono<InChapter>()
  .post('/', async (c) => {
    const asked = await bodyOf(c, newTemplateSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.saveTemplate(c.var.userId, asked, clock.now());
    if (!answer) return c.body(null, 403);
    return 'refused' in answer ? c.json(answer, 409) : c.json<Template>(answer, 201);
  })
  .delete('/:id', async (c) => {
    const id = idIn(c);
    if (!id) return c.body(null, 400);
    const answer = await chapterStore(c.env, c.var.chapter).deleteTemplate(c.var.userId, id);
    if (!answer) return c.body(null, 403);
    return answer === true ? c.body(null, 204) : c.notFound();
  });
