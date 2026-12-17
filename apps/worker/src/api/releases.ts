import {
  releasePreferenceChangeSchema,
  releaseVersionSchema,
  sendReleaseEmailSchema,
  type ReleaseEmailPreview,
  type ReleasePreference,
  type ReleaseRefusal,
  type ReleasesList,
  type SendReleaseEmailResult,
} from '@nucleate/shared/releases';
import { Hono, type Context } from 'hono';
import { mailTakes } from '../auth/outbox';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import {
  deliverEmail,
  mailModeOf,
  outboxInsertFor,
  publicOriginOf,
  reportMailFailure,
  runInChunks,
} from '../mail/deliver';
import type { InChapter } from './api';
import { bodyOf } from './body';

type Answer =
  | ReleasesList
  | ReleasePreference
  | ReleaseEmailPreview
  | SendReleaseEmailResult
  | ReleaseRefusal
  | 'member-changed'
  | 'not-allowed'
  | undefined;

/**
 * Release notes ("What's new") and opt-in release email delivery (story 12.3; R26, R27), under
 * `/api/c/:chapter/releases`, behind session + membership checks and `X-Expected-Member` (412).
 * - `GET /` lists plain-English releases with the member's opt-in flag (and send history for leads).
 * - `GET` / `PUT /preference` reads/updates the signed-in member's own opt-in toggle (default OFF).
 * - `GET /:version/preview` (lead-only, 403 otherwise) returns subject, body, and recipient count
 *   — never exposing any member's personal email address.
 * - `POST /:version/send` (lead-only, requires `{ previewed: true }`) records the send and delivers
 *   release emails strictly for active, non-paused, opted-in members of this chapter.
 */
export const releases = new Hono<InChapter>()
  .get('/', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    return told(c, await store.releasesFor(c.var.userId, c.req.header('X-Expected-Member')));
  })
  .get('/preference', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.releasePreferenceFor(c.var.userId, c.req.header('X-Expected-Member')),
    );
  })
  .put('/preference', async (c) => {
    const asked = await bodyOf(c, releasePreferenceChangeSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.setReleasePreference(
        c.var.userId,
        asked.optedIn,
        clock.now(),
        c.req.header('X-Expected-Member'),
      ),
    );
  })
  .get('/:version/preview', async (c) => {
    const parsedVersion = releaseVersionSchema.safeParse(c.req.param('version'));
    if (!parsedVersion.success) return c.body(null, 404);
    const store = chapterStore(c.env, c.var.chapter);
    return told(
      c,
      await store.releasePreviewFor(
        c.var.userId,
        parsedVersion.data,
        c.var.chapter.name,
        c.req.header('X-Expected-Member'),
      ),
    );
  })
  .post('/:version/send', async (c) => {
    const asked = await bodyOf(c, sendReleaseEmailSchema);
    if (!asked) return c.body(null, 400);
    const parsedVersion = releaseVersionSchema.safeParse(c.req.param('version'));
    if (!parsedVersion.success) return c.body(null, 404);
    const now = clock.now();
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.sendReleaseNotes(
      c.var.userId,
      parsedVersion.data,
      c.var.chapter.name,
      now,
      c.req.header('X-Expected-Member'),
    );
    if (!answer || typeof answer === 'string' || 'refused' in answer) return told(c, answer);

    let deliveredCount = 0;
    const mode = mailModeOf(c.env);
    const eligible = answer.recipients.filter(({ email }) => mailTakes(c.env, email));
    const relativeLink = `/${c.var.chapter.slug}/whats-new`;
    if (mode === 'outbox' && eligible.length > 0) {
      const directory = openDirectory(c.env);
      const rows = eligible.map(({ memberId, email }) =>
        outboxInsertFor(c.env, {
          kind: 'release-notes',
          id: `release-notes:${c.var.chapter.id}:${answer.sent.version}:${memberId}`,
          to: email,
          chapterName: c.var.chapter.name,
          version: answer.sent.version,
          subject: answer.email.subject,
          summary: answer.email.summary,
          sections: answer.email.sections,
          link: relativeLink,
          outboxLink: relativeLink,
          createdAt: now,
        }).onConflictDoNothing(),
      );
      // Chunk batches conservatively to respect D1 parameter/statement limits.
      const chunkSize = 25;
      for (let i = 0; i < rows.length; i += chunkSize) {
        const chunk = rows.slice(i, i + chunkSize);
        const [first, ...rest] = chunk;
        if (first) await directory.batch([first, ...rest]);
      }
      deliveredCount = eligible.length;
    } else if (mode === 'resend' && eligible.length > 0) {
      const origin = publicOriginOf(c.env, c.req.url);
      const outcomes = await runInChunks(eligible, 5, ({ memberId, email }) => {
        const id = `release-notes:${c.var.chapter.id}:${answer.sent.version}:${memberId}`;
        return deliverEmail(c.env, {
          kind: 'release-notes',
          id,
          idempotencyKey: id,
          to: email,
          chapterName: c.var.chapter.name,
          version: answer.sent.version,
          subject: answer.email.subject,
          summary: answer.email.summary,
          sections: answer.email.sections,
          link: `${origin}${relativeLink}`,
          createdAt: now,
        });
      });
      for (const outcome of outcomes) {
        if (outcome.ok) deliveredCount += 1;
        else console.error(reportMailFailure('release-notes', outcome));
      }
    }

    const result: SendReleaseEmailResult = {
      sent: answer.sent,
      deliveredCount,
    };
    return c.json(result, 200);
  });

function told(c: Context<InChapter>, answer: Answer) {
  if (answer === 'member-changed') return c.body(null, 412);
  if (answer === 'not-allowed') return c.body(null, 403);
  if (!answer) return c.body(null, 404);
  return c.json(answer, 'refused' in answer ? 409 : 200);
}
