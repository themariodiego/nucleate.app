import {
  handleFeedbackSchema,
  newFeedbackSchema,
  type FeedbackKind,
  type FeedbackRefusal,
  type LeadFeedbackList,
  type OwnFeedbackList,
} from '@nucleate/shared/feedback';
import { Hono, type Context } from 'hono';
import { outboxTakes } from '../auth/outbox';
import { clock } from '../clock';
import { chapterStore } from '../chapter/doors';
import { demoDomain } from '../demo/demo-data';
import { openDirectory } from '../directory/directory';
import { outbox } from '../directory/schema';
import type { InChapter } from './api';
import { bodyOf, idIn } from './body';

type Answer =
  | OwnFeedbackList
  | LeadFeedbackList
  | { refused: FeedbackRefusal }
  | 'member-changed'
  | 'not-allowed'
  | undefined;

const kindLabels: Record<FeedbackKind, string> = {
  problem: 'Problem',
  idea: 'Idea',
  praise: 'Praise',
};

/**
 * App feedback (stories 10.1 and 10.2; R22), under `/api/c/:chapter`, behind the session and
 * membership checks and bound to the tab's verified member (412 otherwise).
 * - `GET`/`POST /feedback` return ONLY the signed-in member's own feedback items.
 * - `GET /feedback/inbox`, `PATCH /feedback/:id` and `POST /feedback/:id/pass` are lead-only.
 */
export const feedback = new Hono<InChapter>()
  .get('/feedback', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.ownFeedbackFor(c.var.userId, c.req.header('X-Expected-Member')));
  })
  .post('/feedback', async (c) => {
    const asked = await bodyOf(c, newFeedbackSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.sendFeedback(c.var.userId, asked, c.req.header('X-Expected-Member')),
    );
  })
  .get('/feedback/inbox', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.leadFeedbackFor(c.var.userId, c.req.header('X-Expected-Member')));
  })
  .patch('/feedback/:id', async (c) => {
    const id = idIn(c);
    if (!id) return c.body(null, 404);
    const asked = await bodyOf(c, handleFeedbackSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.handleFeedback(c.var.userId, id, asked, c.req.header('X-Expected-Member')),
    );
  })
  .post('/feedback/:id/pass', async (c) => {
    const id = idIn(c);
    if (!id) return c.body(null, 404);
    const raw = await c.req.text();
    if (raw.trim() !== '') {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return c.body(null, 400);
      }
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        Array.isArray(parsed) ||
        Object.keys(parsed).length > 0
      ) {
        return c.body(null, 400);
      }
    }
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.passFeedbackToMaintainers(
      c.var.userId,
      id,
      c.req.header('X-Expected-Member'),
    );
    if (!answer || typeof answer === 'string') return told(c, answer);
    if (__LOCAL_OR_PREVIEW__ && answer.handoff) {
      const maintainerAddress = `maintainers@${demoDomain}`;
      if (outboxTakes(c.env, maintainerAddress)) {
        const { handoff } = answer;
        const senderLine = handoff.senderName
          ? `Sender: ${handoff.senderName}`
          : 'Sender: Anonymous (name not shared)';
        await openDirectory(c.env)
          .insert(outbox)
          .values({
            id: `maintainer-feedback:${handoff.id}`,
            to: maintainerAddress,
            link: `/${c.var.chapter.slug}/feedback`,
            message: {
              kind: 'maintainer-feedback',
              summary: `${kindLabels[handoff.kind]} passed from ${c.var.chapter.name}`,
              sections: [
                {
                  heading: 'Feedback',
                  lines: [
                    handoff.body,
                    `Page: ${handoff.page}`,
                    `App version: ${handoff.appVersion}`,
                    senderLine,
                  ],
                },
              ],
            },
            createdAt: clock.now(),
          })
          .onConflictDoNothing()
          .run();
      }
    }
    return c.json(answer.list, 200);
  });

function told(c: Context<InChapter>, answer: Answer) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (answer === 'not-allowed') return c.body(null, 403);
  if (!answer) return c.body(null, 404);
  return c.json(answer, 'refused' in answer ? 409 : 200);
}
