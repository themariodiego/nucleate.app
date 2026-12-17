import { can, type InviteRefused } from '@nucleate/shared';
import {
  confirmMembersImportSchema,
  importLimits,
  importPastEventsSchema,
  previewMembersImportSchema,
  type ConfirmMembersImportResult,
  type ImportContext,
  type ImportEventsRefused,
  type ImportPastEventsResult,
  type ImportRequestChanged,
  type PreviewMembersImportResult,
} from '@nucleate/shared/imports';
import { and, eq, inArray } from 'drizzle-orm';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { invitationTo } from '../auth/invitation';
import { mailTakes, mayHaveEmailWritten, whereEmailIsKept } from '../auth/outbox';
import { checkInviteRateLimit, tooManyRequestsResponse } from '../auth/rate-limit';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import { openDirectory } from '../directory/directory';
import { invitations as sent, users } from '../directory/schema';
import { deliverEmailBatch, mailModeOf, publicOriginOf, reportMailFailure } from '../mail/deliver';
import type { InChapter } from './api';
import { bodyOf } from './body';
import { ofTheDemo } from './invitations';

const limitBody = bodyLimit({
  maxSize: importLimits.bytes,
  onError: (c) => c.body(null, 413),
});

/**
 * Chapter data imports for leads (story 11.5; N4), mounted at `/api/c/:chapter/imports`.
 * Every route requires session + chapter membership + active lead role (`403` otherwise) and
 * checks `X-Expected-Member` (`412` on mismatch). Member preview/confirm never discloses whether
 * an email has an account in another chapter.
 */
export const imports = new Hono<InChapter>()
  .get('/', async (c) => {
    const store = chapterStore(c.env, c.var.chapter);
    const context = await store.importContextFor(
      c.var.userId,
      c.var.chapter.name,
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    if (context === 'member-changed') return c.body(null, 412);
    return context ? c.json<ImportContext>(context) : c.body(null, 403);
  })
  .post('/members/preview', whereEmailIsKept, limitBody, async (c) => {
    const asked = await bodyOf(c, previewMembersImportSchema);
    if (!asked) return c.body(null, 400);
    const { id: chapterId } = c.var.chapter;
    const emails = asked.people.map(({ email }) => email);
    const directory = openDirectory(c.env);
    const store = chapterStore(c.env, c.var.chapter);
    const known = await directory.select().from(users).where(inArray(users.email, emails));
    const withIds = asked.people.map((person) => ({
      ...person,
      userId: known.find(({ email }) => email === person.email)?.id,
    }));
    const barred = [
      ...ofTheDemo(chapterId, emails),
      ...emails
        .filter((email) => !mailTakes(c.env, email))
        .map((email) => ({ email, reason: 'address' as const })),
    ];
    const preview = await store.previewMembersImport(
      c.var.userId,
      withIds,
      barred,
      c.req.header('X-Expected-Member'),
    );
    if (preview === 'member-changed') return c.body(null, 412);
    return preview ? c.json<PreviewMembersImportResult>(preview) : c.body(null, 403);
  })
  .post('/members', whereEmailIsKept, mayHaveEmailWritten, limitBody, async (c) => {
    const asked = await bodyOf(c, confirmMembersImportSchema);
    if (!asked) return c.body(null, 400);
    const { id: chapterId, name: chapterName } = c.var.chapter;
    const { requestId, people } = asked;
    const emails = people.map(({ email }) => email);
    const [directory, store, now] = [
      openDirectory(c.env),
      chapterStore(c.env, c.var.chapter),
      clock.now(),
    ];
    const expected = c.req.header('X-Expected-Member');
    const actor = await store.profileOf(c.var.userId);
    if (actor && expected !== undefined && actor.id !== expected) return c.body(null, 412);
    if (!actor || !can(actor, 'import-data')) return c.body(null, 403);
    const verdict = await checkInviteRateLimit(c.env, chapterId, c.var.userId, now, people.length);
    if (!verdict.allowed) return tooManyRequestsResponse(verdict.retryAfterSeconds);
    const known = await directory.select().from(users).where(inArray(users.email, emails));
    const withIds = people.map((person) => ({
      ...person,
      userId: known.find(({ email }) => email === person.email)?.id,
    }));
    const barred = [
      ...ofTheDemo(chapterId, emails),
      ...emails
        .filter((email) => !mailTakes(c.env, email))
        .map((email) => ({ email, reason: 'address' as const })),
    ];
    const committed = await store.commitMembersImport(
      c.var.userId,
      requestId,
      withIds,
      now,
      barred,
      c.req.header('X-Expected-Member'),
    );
    if (committed === 'member-changed') return c.body(null, 412);
    if (!committed) return c.body(null, 403);
    if ('refused' in committed) {
      return committed.refused === 'changed'
        ? c.json<ImportRequestChanged>(committed, 409)
        : c.json<InviteRefused>(committed, 409);
    }

    if (!committed.replayed && committed.invited.length > 0) {
      const origin = publicOriginOf(c.env, c.req.url);
      const prepared = await Promise.all(
        committed.invited.map(({ id, email }) =>
          invitationTo(c.env, { email, chapterId, chapterName, invitationId: id }, origin, now),
        ),
      );
      try {
        const [first, ...rest] = prepared.flatMap(({ statements }) => statements);
        if (first) await directory.batch([first, ...rest]);
      } catch (error) {
        await store.rollbackMembersImport(
          c.var.userId,
          requestId,
          committed.invited.map(({ id }) => id),
          committed.auditId,
        );
        throw error;
      }
      if (mailModeOf(c.env) === 'resend' && prepared.length > 0) {
        const outcome = await deliverEmailBatch(
          c.env,
          prepared.map(({ outbound }) => outbound),
          { idempotencyKey: `import-members:${chapterId}:${requestId}` },
        );
        if (outcome.failedIndexes.length > 0) {
          if (outcome.firstFailure) {
            console.error(reportMailFailure('invitation', outcome.firstFailure));
          }
          const failedIds = outcome.failedIndexes.flatMap((idx) => {
            const item = prepared[idx];
            return item ? [item.invitationId] : [];
          });
          if (failedIds.length > 0) {
            await directory
              .delete(sent)
              .where(and(eq(sent.chapterId, chapterId), inArray(sent.invitationId, failedIds)));
          }
          if (outcome.deliveredIndexes.length === 0) {
            await store.rollbackMembersImport(
              c.var.userId,
              requestId,
              committed.invited.map(({ id }) => id),
              committed.auditId,
            );
          } else if (failedIds.length > 0) {
            await store.cancelInvitations(c.var.userId, failedIds, now);
          }
          return c.body(null, 502);
        }
      }
    }

    return c.json<ConfirmMembersImportResult>(
      { memberId: committed.memberId, invitedCount: committed.invitedCount },
      201,
    );
  })
  .post('/events', limitBody, async (c) => {
    const asked = await bodyOf(c, importPastEventsSchema);
    if (!asked) return c.body(null, 400);
    const store = chapterStore(c.env, c.var.chapter);
    const answer = await store.importPastEvents(
      c.var.userId,
      asked,
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    if (answer === 'member-changed') return c.body(null, 412);
    if (!answer) return c.body(null, 403);
    if ('refused' in answer) return c.json<ImportEventsRefused>(answer, 409);
    return c.json<ImportPastEventsResult>(answer, 201);
  });
