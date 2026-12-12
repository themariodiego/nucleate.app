import {
  slackConfigChangeSchema,
  slackTestRequestSchema,
  type SlackConfigResponse,
  type SlackRefused,
  type SlackTestResponse,
} from '@nucleate/shared/slack';
import { Hono } from 'hono';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import type { InChapter } from './api';

/**
 * Chapter Slack webhook configuration and test posts (story 11.4; N3), under `/api/c/:chapter/slack`.
 * Behind session and chapter membership checks; every route requires active chapter lead permission
 * (`manage-slack`, 403 for non-leads) and enforces `X-Expected-Member` (412 on mismatch).
 */
export const slack = new Hono<InChapter>()
  .get('/', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.slackConfigFor(c.var.userId, c.req.header('X-Expected-Member'));
    if (answer === 'member-changed') return c.body(null, 412);
    if (!answer) return c.body(null, 403);
    return c.json<SlackConfigResponse>(answer);
  })
  .put('/', async (c) => {
    const parsed = slackConfigChangeSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? 'Invalid Slack settings.';
      return c.json({ error: message }, 400);
    }
    const store = chapterStore(c.env, c.var.chapter);
    const { expectedMember, ...change } = parsed.data;
    const expected = expectedMember ?? c.req.header('X-Expected-Member');
    const answer = await store.saveSlackConfig(c.var.userId, change, clock.now(), expected);
    if (answer === 'member-changed') return c.body(null, 412);
    if (!answer) return c.body(null, 403);
    return c.json<SlackConfigResponse>(answer);
  })
  .post('/test', async (c) => {
    const parsed = slackTestRequestSchema.safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const expected = parsed.data.expectedMember ?? c.req.header('X-Expected-Member');
    const answer = await store.sendSlackTest(
      c.var.userId,
      c.var.chapter.name,
      clock.now(),
      expected,
    );
    if (answer === 'member-changed') return c.body(null, 412);
    if (!answer) return c.body(null, 403);
    if ('refused' in answer) return c.json<SlackRefused>(answer, 409);
    return c.json<SlackTestResponse>(answer);
  });
