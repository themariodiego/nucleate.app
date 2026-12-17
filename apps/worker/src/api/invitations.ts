import { can, inviteSchema, type InviteRefused, type PendingInvitations } from '@nucleate/shared';
import { and, eq, inArray } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import { invitationTo } from '../auth/invitation';
import { mailTakes, mayHaveEmailWritten, whereEmailIsKept } from '../auth/outbox';
import { checkInviteRateLimit, tooManyRequestsResponse } from '../auth/rate-limit';
import { hashOf } from '../auth/session';
import { chapterStore } from '../chapter/doors';
import { clock } from '../clock';
import { demoChapters } from '../demo/demo-data';
import { openDirectory } from '../directory/directory';
import { invitations as sent, users } from '../directory/schema';
import { deliverEmailBatch, mailModeOf, publicOriginOf, reportMailFailure } from '../mail/deliver';
import type { InChapter } from './api';

const day = 24 * 60 * 60_000;

/**
 * Who is invited to the chapter and has not joined, for a member who may invite: who and as what
 * from the chapter's store, and from the directory how long each invitation still works, in days
 * begun. An invitation the directory holds no link for opens nothing, and counts as expired.
 */
async function pendingIn(
  c: Context<InChapter>,
): Promise<PendingInvitations | 'member-changed' | undefined> {
  const { id: chapterId } = c.var.chapter;
  const waiting = await chapterStore(c.env, c.var.chapter).invitationsFor(
    c.var.userId,
    c.req.header('X-Expected-Member'),
  );
  if (!waiting || waiting === 'member-changed') return waiting;
  const links = await openDirectory(c.env)
    .select({ id: sent.invitationId, expiresAt: sent.expiresAt })
    .from(sent)
    .where(eq(sent.chapterId, chapterId));
  const now = clock.now().getTime();
  const daysLeft = (id: string) => {
    const ends = links.find((link) => link.id === id)?.expiresAt.getTime() ?? now;
    return Math.max(0, Math.ceil((ends - now) / day));
  };
  return {
    invitations: waiting.map(({ id, email, role }) => ({
      id,
      email,
      role,
      daysLeft: daysLeft(id),
    })),
  };
}

/**
 * The demo people's emails among these, for a chapter that is not the demo data's: the demo door
 * signs anybody in as a demo person, and would open into a chapter that one of them had joined.
 * They are refused as an address that cannot be invited, which says nothing of whose it is. The
 * switch is the build's: where the demo routes are left out, so are the demo data's names.
 */
export const ofTheDemo = (chapterId: string, emails: string[]): InviteRefused['refused'] =>
  __LOCAL_OR_PREVIEW__ && !demoChapters.some(({ id }) => id === chapterId)
    ? emails
        .filter((email) =>
          demoChapters.some(({ people }) => people.some((demo) => demo.email === email)),
        )
        .map((email) => ({ email, reason: 'address' }))
    : [];

/**
 * The directory's rows of invitations that the chapter's store has just named. An invitation's
 * id is never taken to the directory without its chapter's: the id alone would reach any chapter's.
 */
const ofThisChapter = (chapterId: string, ids: string[]) =>
  and(eq(sent.chapterId, chapterId), inArray(sent.invitationId, ids));

/**
 * A chapter's invitations, for its leads: inviting, seeing who is invited and has not joined,
 * sending one again and cancelling one. Mounted at `/api/c/:chapter/invitations`, behind the
 * session and the membership check like every route of a chapter; who may is decided in the
 * chapter's store, by the one permissions function, and anybody else is answered 403.
 *
 * It answers in the local app, on the preview (behind the demo door's code, for demo addresses
 * only), and in production when Resend and an HTTPS `APP_ORIGIN` are configured.
 */
export const invitations = new Hono<InChapter>()
  .use(whereEmailIsKept)
  .get('/', async (c) => {
    const pending = await pendingIn(c);
    if (pending === 'member-changed') return c.body(null, 412);
    return pending ? c.json(pending) : c.body(null, 403);
  })
  // All of a list or nobody. The chapter's store is written first and says who is refused; then
  // one batch in the directory writes every link (and outbox rows in local/preview), and if that
  // fails the store takes its rows back. In production, emails are delivered via Resend once the
  // batch commits.
  .post('/', mayHaveEmailWritten, async (c) => {
    const asked = inviteSchema.safeParse(await c.req.json().catch(() => undefined));
    if (!asked.success) return c.body(null, 400);
    const [{ id: chapterId, name: chapterName }, { people }] = [c.var.chapter, asked.data];
    const emails = people.map(({ email }) => email);
    const [directory, store, now] = [
      openDirectory(c.env),
      chapterStore(c.env, c.var.chapter),
      clock.now(),
    ];
    // Confirm identity and invite permission before consuming the shared chapter bucket so a
    // non-lead or stale session cannot exhaust invitations for chapter leads.
    const expected = c.req.header('X-Expected-Member');
    const actor = await store.profileOf(c.var.userId);
    if (actor && expected !== undefined && actor.id !== expected) return c.body(null, 412);
    if (!actor || !can(actor, 'invite')) return c.body(null, 403);
    const verdict = await checkInviteRateLimit(c.env, chapterId, c.var.userId, now);
    if (!verdict.allowed) return tooManyRequestsResponse(verdict.retryAfterSeconds);
    const known = await directory.select().from(users).where(inArray(users.email, emails));
    const withIds = people.map((person) => ({
      ...person,
      userId: known.find(({ email }) => email === person.email)?.id,
    }));
    const barred = [
      ...ofTheDemo(chapterId, emails),
      // An address the environment's email channel does not take is refused, keeping nothing of it.
      ...emails
        .filter((email) => !mailTakes(c.env, email))
        .map((email) => ({ email, reason: 'address' as const })),
    ];
    const answer = await store.invite(
      c.var.userId,
      withIds,
      now,
      barred,
      c.req.header('X-Expected-Member'),
    );
    if (!answer) return c.body(null, 403);
    if ('refused' in answer) return c.json<InviteRefused>(answer, 409);
    const origin = publicOriginOf(c.env, c.req.url);
    const prepared = await Promise.all(
      answer.invited.map(({ id, email }) =>
        invitationTo(c.env, { email, chapterId, chapterName, invitationId: id }, origin, now),
      ),
    );
    try {
      const [first, ...rest] = prepared.flatMap(({ statements }) => statements);
      if (first) await directory.batch([first, ...rest]);
    } catch (error) {
      await store.cancelInvitations(
        c.var.userId,
        answer.invited.map(({ id }) => id),
        now,
        undefined,
        answer.auditIds,
      );
      throw error;
    }
    if (mailModeOf(c.env) === 'resend' && prepared.length > 0) {
      const batchHash = await hashOf(
        `${chapterId}:${prepared.map(({ invitationId }) => invitationId).join(',')}`,
      );
      const outcome = await deliverEmailBatch(
        c.env,
        prepared.map(({ outbound }) => outbound),
        { idempotencyKey: `invitations:${batchHash.slice(0, 32)}` },
      );
      if (outcome.failedIndexes.length > 0) {
        if (outcome.firstFailure) {
          console.error(reportMailFailure('invitation', outcome.firstFailure));
        }
        const failedIds = outcome.failedIndexes.flatMap((idx) => {
          const item = prepared[idx];
          return item ? [item.invitationId] : [];
        });
        const failedAuditIds = outcome.failedIndexes.flatMap((idx) => {
          const auditId = answer.auditIds[idx];
          return auditId ? [auditId] : [];
        });
        if (failedIds.length > 0) {
          await directory.delete(sent).where(ofThisChapter(chapterId, failedIds));
          await store.cancelInvitations(
            c.var.userId,
            failedIds,
            now,
            undefined,
            failedAuditIds.length > 0 ? failedAuditIds : undefined,
          );
        }
        return c.body(null, 502);
      }
    }
    const pending = await pendingIn(c);
    return pending === 'member-changed'
      ? c.body(null, 412)
      : c.json(pending ?? { invitations: [] }, 201);
  })
  // A new link in the old one's place, for fourteen days from now: only a hash of a link is kept,
  // so the same one cannot be sent twice, and the one before opens nothing from here on.
  .post('/:id/resend', mayHaveEmailWritten, async (c) => {
    const { id: chapterId, name: chapterName } = c.var.chapter;
    const waiting = await chapterStore(c.env, c.var.chapter).invitationsFor(
      c.var.userId,
      c.req.header('X-Expected-Member'),
    );
    if (waiting === 'member-changed') return c.body(null, 412);
    if (!waiting) return c.body(null, 403);
    const invited = waiting.find(({ id }) => id === c.req.param('id'));
    if (!invited || !mailTakes(c.env, invited.email)) return c.notFound();
    const now = clock.now();
    const verdict = await checkInviteRateLimit(c.env, chapterId, c.var.userId, now);
    if (!verdict.allowed) return tooManyRequestsResponse(verdict.retryAfterSeconds);
    const directory = openDirectory(c.env);
    const [{ email, id: invitationId }, origin] = [invited, publicOriginOf(c.env, c.req.url)];
    const prepared = await invitationTo(
      c.env,
      { email, chapterId, chapterName, invitationId },
      origin,
      now,
    );
    await directory.batch([
      directory.delete(sent).where(ofThisChapter(chapterId, [invitationId])),
      ...prepared.statements,
    ]);
    const outcome = await prepared.send();
    if (!outcome.ok) {
      console.error(reportMailFailure('invitation', outcome));
      return c.body(null, 502);
    }
    return c.body(null, 204);
  })
  // The store's row goes first, and with it the right to join; then the link.
  .delete('/:id', async (c) => {
    const [{ id: chapterId }, id] = [c.var.chapter, c.req.param('id')];
    const store = chapterStore(c.env, c.var.chapter);
    const cancelled = await store.cancelInvitations(
      c.var.userId,
      [id],
      clock.now(),
      c.req.header('X-Expected-Member'),
    );
    if (!cancelled) return c.body(null, 403);
    if (cancelled.length === 0) return c.notFound();
    await openDirectory(c.env).delete(sent).where(ofThisChapter(chapterId, cancelled));
    return c.body(null, 204);
  });
