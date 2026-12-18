import { can, type Notifications, type Role } from '@nucleate/shared';
import type {
  FeedbackKind,
  FeedbackRefusal,
  HandleFeedback,
  LeadFeedbackItem,
  LeadFeedbackList,
  NewFeedback,
  OwnFeedbackItem,
  OwnFeedbackList,
} from '@nucleate/shared/feedback';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import { outboxTakes } from '../auth/outbox';
import { demoDomain } from '../demo/demo-data';
import { deliverEmail, mailModeOf, publicOriginOf, reportMailFailure } from '../mail/deliver';
import type { Transaction } from './chapter-store';
import { feedback, feedbackNotifications, members } from './schema';
import { nameKept, settingsForWeek } from './settings';

interface Actor {
  id: string;
  role: Role;
}

const kindLabels: Record<FeedbackKind, string> = {
  problem: 'Problem',
  idea: 'Idea',
  praise: 'Praise',
};

/** Redacted maintainer handoff payload returned until delivery to maintainers is confirmed. */
export interface MaintainerFeedbackHandoff {
  id: string;
  /** Authoritative chapter display name (`nameKept(tx) ?? directoryName`) so inline and alarm retries are byte-identical. */
  chapterName: string;
  kind: FeedbackKind;
  body: string;
  page: string;
  appVersion: string;
  /** Included ONLY when the sender explicitly opted in (`shareNameWithMaintainers === true`). */
  senderName: string | null;
}

export type MaintainerFeedbackDeliveryOutcome = 'delivered' | 'skipped' | 'retry' | 'failed';

/**
 * Delivers one maintainer feedback handoff through the environment-selected email channel
 * (`apps/worker/src/mail/deliver.ts`) under a deterministic idempotency key
 * (`maintainer-feedback:<id>`), so retries or alarm sweeps can never deliver the same item twice:
 * - `local` / `preview` (`outbox`): deterministic D1 `outbox` insert with `onConflictDoNothing`.
 * - `production` (`resend` with `MAINTAINER_EMAIL` set): sends via Resend to `env.MAINTAINER_EMAIL`
 *   using trusted `APP_ORIGIN` and `Idempotency-Key: maintainer-feedback:<id>`.
 * - Disabled or `MAINTAINER_EMAIL` unset: returns `'skipped'` without calling Resend or writing `outbox`.
 */
export async function deliverMaintainerFeedback(
  env: Env,
  chapterSlug: string,
  handoff: MaintainerFeedbackHandoff,
  now: Date,
  options: { requestUrl?: string; maxAttempts?: number } = {},
): Promise<MaintainerFeedbackDeliveryOutcome> {
  const senderLine = handoff.senderName
    ? `Sender: ${handoff.senderName}`
    : 'Sender: Anonymous (name not shared)';
  const summary = `${kindLabels[handoff.kind]} passed from ${handoff.chapterName}`;
  const sections = [
    {
      heading: 'Feedback',
      lines: [
        handoff.body,
        `Page: ${handoff.page}`,
        `App version: ${handoff.appVersion}`,
        senderLine,
      ],
    },
  ];
  const mailId = `maintainer-feedback:${handoff.id}`;
  const relativeLink = `/${chapterSlug}/feedback`;
  const mode = mailModeOf(env);
  if (__LOCAL_OR_PREVIEW__ && mode === 'outbox') {
    const maintainerAddress = `maintainers@${demoDomain}`;
    if (!outboxTakes(env, maintainerAddress)) return 'skipped';
    const outcome = await deliverEmail(env, {
      kind: 'maintainer-feedback',
      id: mailId,
      to: maintainerAddress,
      chapterName: handoff.chapterName,
      summary,
      sections,
      link: relativeLink,
      outboxLink: relativeLink,
      createdAt: now,
    });
    return outcome.ok ? 'delivered' : outcome.retryable ? 'retry' : 'failed';
  }
  if (mode === 'resend') {
    const maintainerAddress = env.MAINTAINER_EMAIL?.trim();
    if (!maintainerAddress) return 'skipped';
    const origin = publicOriginOf(env, options.requestUrl);
    const outcome = await deliverEmail(
      env,
      {
        kind: 'maintainer-feedback',
        id: mailId,
        idempotencyKey: mailId,
        to: maintainerAddress,
        chapterName: handoff.chapterName,
        summary,
        sections,
        link: `${origin}${relativeLink}`,
        createdAt: now,
      },
      options.maxAttempts !== undefined ? { maxAttempts: options.maxAttempts } : {},
    );
    if (!outcome.ok) {
      console.error(reportMailFailure('maintainer-feedback', outcome));
      return outcome.retryable ? 'retry' : 'failed';
    }
    return 'delivered';
  }
  return 'skipped';
}

/**
 * The asking member's own app feedback in this chapter, newest first (story 10.1; R22).
 * Only the sender's rows are returned; lead triage is a separate inbox (story 10.2).
 */
export function ownFeedbackFor(tx: Transaction, actor: Actor): OwnFeedbackList {
  const { timeZone } = settingsForWeek(tx);
  const rows = tx
    .select()
    .from(feedback)
    .where(eq(feedback.memberId, actor.id))
    .orderBy(desc(feedback.createdAt), asc(feedback.id))
    .all();
  return {
    memberId: actor.id,
    timeZone,
    items: rows.map((row): OwnFeedbackItem => ({
      id: row.id,
      kind: row.kind,
      body: row.body,
      page: row.page,
      appVersion: row.appVersion,
      status: row.status,
      reply: row.reply,
      repliedAt: row.repliedAt ? row.repliedAt.toISOString() : null,
      shareNameWithMaintainers: row.shareNameWithMaintainers,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

/**
 * Stores one feedback item for the asking member under a server-generated id and a per-member
 * `(memberId, clientId)` idempotency key. Retrying with the same fields is idempotent; reusing
 * the same `clientId` with different fields is refused (`changed`). Another member using the
 * same `clientId` gets their own row so no cross-member UUID oracle exists.
 */
export function sendFeedback(
  tx: Transaction,
  actor: Actor,
  asked: NewFeedback,
  now: Date,
): FeedbackRefusal | 'not-allowed' | undefined {
  if (!can(actor, 'send-feedback')) return 'not-allowed';
  const existing = tx
    .select()
    .from(feedback)
    .where(and(eq(feedback.memberId, actor.id), eq(feedback.clientId, asked.clientId)))
    .get();
  if (existing) {
    const same = (
      ['kind', 'body', 'page', 'appVersion', 'shareNameWithMaintainers'] as const
    ).every((key) => existing[key] === asked[key]);
    return same ? undefined : 'changed';
  }
  tx.insert(feedback)
    .values({
      id: crypto.randomUUID(),
      memberId: actor.id,
      clientId: asked.clientId,
      kind: asked.kind,
      body: asked.body,
      page: asked.page,
      appVersion: asked.appVersion,
      status: 'new',
      shareNameWithMaintainers: asked.shareNameWithMaintainers,
      createdAt: now,
    })
    .run();
  return undefined;
}

/**
 * The chapter's feedback inbox for active leads, newest first (story 10.2; R22).
 * Refused (`not-allowed`) for coordinators and members.
 */
export function leadFeedbackFor(tx: Transaction, actor: Actor): LeadFeedbackList | 'not-allowed' {
  if (!can(actor, 'handle-feedback')) return 'not-allowed';
  const { timeZone } = settingsForWeek(tx);
  const rows = tx.select().from(feedback).orderBy(desc(feedback.createdAt), asc(feedback.id)).all();
  const memberIds = Array.from(
    new Set(
      rows.flatMap((row) => (row.repliedBy ? [row.memberId, row.repliedBy] : [row.memberId])),
    ),
  );
  const names = new Map<string, string | null>();
  if (memberIds.length > 0) {
    for (const person of tx
      .select({ id: members.id, name: members.name })
      .from(members)
      .where(inArray(members.id, memberIds))
      .all()) {
      names.set(person.id, person.name);
    }
  }
  return {
    memberId: actor.id,
    timeZone,
    items: rows.map((row): LeadFeedbackItem => ({
      id: row.id,
      kind: row.kind,
      body: row.body,
      page: row.page,
      appVersion: row.appVersion,
      status: row.status,
      reply: row.reply,
      repliedAt: row.repliedAt ? row.repliedAt.toISOString() : null,
      repliedByName: row.repliedBy ? (names.get(row.repliedBy) ?? null) : null,
      senderName: names.get(row.memberId) ?? null,
      shareNameWithMaintainers: row.shareNameWithMaintainers,
      passedToMaintainersAt: row.passedToMaintainersAt
        ? row.passedToMaintainersAt.toISOString()
        : null,
      createdAt: row.createdAt.toISOString(),
    })),
  };
}

/**
 * Marks a feedback item's status (`new`, `planned`, `done`, `not_now`) and optional reply
 * (story 10.2; R22). Notifies the sender whenever the status actually changes, and does not
 * notify on reply-only edits when status stays the same.
 */
export function handleFeedback(
  tx: Transaction,
  actor: Actor,
  id: string,
  asked: HandleFeedback,
  now: Date,
): { list: LeadFeedbackList; notifyMemberId?: string } | 'not-allowed' | undefined {
  if (!can(actor, 'handle-feedback')) return 'not-allowed';
  const existing = tx.select().from(feedback).where(eq(feedback.id, id)).get();
  if (!existing) return undefined;
  const statusChanged = existing.status !== asked.status;
  const replyChanged = existing.reply !== asked.reply;
  tx.update(feedback)
    .set({
      status: asked.status,
      ...(replyChanged && {
        reply: asked.reply,
        repliedAt: asked.reply ? now : null,
        repliedBy: asked.reply ? actor.id : null,
      }),
    })
    .where(eq(feedback.id, id))
    .run();
  if (statusChanged) {
    tx.insert(feedbackNotifications)
      .values({
        id: crypto.randomUUID(),
        feedbackId: existing.id,
        memberId: existing.memberId,
        byId: actor.id,
        status: asked.status,
        read: false,
        createdAt: now,
      })
      .run();
  }
  const list = leadFeedbackFor(tx, actor);
  if (list === 'not-allowed') return list;
  return { list, ...(statusChanged ? { notifyMemberId: existing.memberId } : {}) };
}

/**
 * Passes a feedback item to the app's maintainers in one click (story 10.2; R22).
 * Records intent (`passedToMaintainersAt`) inside the chapter DO while leaving
 * `maintainerDeliveredAt` null until delivery is confirmed — either to `env.MAINTAINER_EMAIL` via
 * Resend in production or to the directory D1 `outbox` in local/preview environments. While
 * `maintainerDeliveredAt` is still null, retrying keeps the original `passedToMaintainersAt`
 * timestamp and returns the redacted handoff payload (with the chapter's authoritative display
 * name) so transient delivery failures recover cleanly via lead retry or per-item DO alarm retry
 * under `Idempotency-Key: maintainer-feedback:<id>`. Once `maintainerDeliveredAt` is set,
 * subsequent calls return `handoff: null`.
 */
export function passFeedbackToMaintainers(
  tx: Transaction,
  actor: Actor,
  id: string,
  chapterName: string,
  now: Date,
):
  | { list: LeadFeedbackList; handoff: MaintainerFeedbackHandoff | null }
  | 'not-allowed'
  | undefined {
  if (!can(actor, 'handle-feedback')) return 'not-allowed';
  const existing = tx
    .select({
      id: feedback.id,
      kind: feedback.kind,
      body: feedback.body,
      page: feedback.page,
      appVersion: feedback.appVersion,
      shareNameWithMaintainers: feedback.shareNameWithMaintainers,
      passedToMaintainersAt: feedback.passedToMaintainersAt,
      maintainerDeliveredAt: feedback.maintainerDeliveredAt,
      senderName: members.name,
    })
    .from(feedback)
    .innerJoin(members, eq(members.id, feedback.memberId))
    .where(eq(feedback.id, id))
    .get();
  if (!existing) return undefined;
  if (existing.passedToMaintainersAt && existing.maintainerDeliveredAt) {
    const list = leadFeedbackFor(tx, actor);
    return list === 'not-allowed' ? list : { list, handoff: null };
  }
  if (!existing.passedToMaintainersAt) {
    tx.update(feedback).set({ passedToMaintainersAt: now }).where(eq(feedback.id, id)).run();
  }
  const list = leadFeedbackFor(tx, actor);
  if (list === 'not-allowed') return list;
  return {
    list,
    handoff: {
      id: existing.id,
      chapterName: nameKept(tx) ?? chapterName,
      kind: existing.kind,
      body: existing.body,
      page: existing.page,
      appVersion: existing.appVersion,
      senderName: existing.shareNameWithMaintainers ? existing.senderName : null,
    },
  };
}

/** Records that a passed feedback item has been durably delivered to maintainers. */
export function confirmMaintainerFeedbackDelivered(
  tx: Transaction,
  id: string,
  now: Date,
): boolean {
  const [updated] = tx
    .update(feedback)
    .set({ maintainerDeliveredAt: now })
    .where(
      and(
        eq(feedback.id, id),
        isNotNull(feedback.passedToMaintainersAt),
        isNull(feedback.maintainerDeliveredAt),
      ),
    )
    .returning({ id: feedback.id })
    .all();
  return updated !== undefined;
}

/** Returns the subset of `ids` that still exist with their sender and await confirmed delivery. */
export function pendingMaintainerFeedbackIds(tx: Transaction, ids: readonly string[]): Set<string> {
  const pending = new Set<string>();
  for (let offset = 0; offset < ids.length; offset += 100) {
    const chunk = ids.slice(offset, offset + 100);
    for (const row of tx
      .select({ id: feedback.id })
      .from(feedback)
      .innerJoin(members, eq(members.id, feedback.memberId))
      .where(
        and(
          inArray(feedback.id, chunk),
          isNotNull(feedback.passedToMaintainersAt),
          isNull(feedback.maintainerDeliveredAt),
        ),
      )
      .all()) {
      pending.add(row.id);
    }
  }
  return pending;
}

/** One passed feedback item awaiting confirmed maintainer delivery, or `undefined` if settled/deleted. */
export function pendingMaintainerFeedbackFor(
  tx: Transaction,
  id: string,
  chapterName: string,
): MaintainerFeedbackHandoff | undefined {
  const row = tx
    .select({
      id: feedback.id,
      kind: feedback.kind,
      body: feedback.body,
      page: feedback.page,
      appVersion: feedback.appVersion,
      shareNameWithMaintainers: feedback.shareNameWithMaintainers,
      senderName: members.name,
    })
    .from(feedback)
    .innerJoin(members, eq(members.id, feedback.memberId))
    .where(
      and(
        eq(feedback.id, id),
        isNotNull(feedback.passedToMaintainersAt),
        isNull(feedback.maintainerDeliveredAt),
      ),
    )
    .get();
  if (!row) return undefined;
  return {
    id: row.id,
    chapterName: nameKept(tx) ?? chapterName,
    kind: row.kind,
    body: row.body,
    page: row.page,
    appVersion: row.appVersion,
    senderName: row.shareNameWithMaintainers ? row.senderName : null,
  };
}

/** Short single-line snippet of a feedback message for notification sentences. */
function feedbackSnippet(body: string): string {
  const firstLine = body.split(/\r?\n/, 1)[0]?.trim() ?? '';
  const clean = firstLine.replace(/\.+$/, '') || firstLine;
  return clean.length > 60 ? clean.slice(0, 59).trimEnd() + '…' : clean;
}

/** Sender notifications created when a lead changes the status of their feedback (story 10.2). */
export function feedbackStatusNotices(
  tx: Transaction,
  memberId: string,
  limit: number,
  unread: boolean,
): Notifications['notifications'] {
  return tx
    .select({
      id: feedbackNotifications.id,
      feedbackId: feedbackNotifications.feedbackId,
      status: feedbackNotifications.status,
      at: feedbackNotifications.createdAt,
      by: members.name,
      body: feedback.body,
    })
    .from(feedbackNotifications)
    .innerJoin(feedback, eq(feedback.id, feedbackNotifications.feedbackId))
    .innerJoin(members, eq(members.id, feedbackNotifications.byId))
    .where(
      and(
        eq(feedbackNotifications.memberId, memberId),
        unread ? eq(feedbackNotifications.read, false) : undefined,
      ),
    )
    .orderBy(desc(feedbackNotifications.createdAt), desc(feedbackNotifications.id))
    .limit(limit)
    .all()
    .map((row) => ({
      id: 'feedback:' + row.id,
      kind: 'feedback-status' as const,
      by: row.by,
      status: row.status,
      at: row.at.toISOString(),
      subject: { kind: 'feedback' as const, id: row.feedbackId, title: feedbackSnippet(row.body) },
    }));
}

/** Unread feedback status-change notifications for one member. */
export function unreadFeedbackStatusCount(tx: Transaction, memberId: string): number {
  return (
    tx
      .select({ n: count() })
      .from(feedbackNotifications)
      .where(
        and(eq(feedbackNotifications.memberId, memberId), eq(feedbackNotifications.read, false)),
      )
      .get()?.n ?? 0
  );
}

/** Marks one feedback status notification read for its sender and returns its feedback target. */
export function openFeedbackStatusNotice(tx: Transaction, memberId: string, noticeId: string) {
  const [notice] = tx
    .update(feedbackNotifications)
    .set({ read: true })
    .where(
      and(eq(feedbackNotifications.memberId, memberId), eq(feedbackNotifications.id, noticeId)),
    )
    .returning({ id: feedbackNotifications.feedbackId })
    .all();
  return notice ? { kind: 'feedback' as const, id: notice.id } : undefined;
}
