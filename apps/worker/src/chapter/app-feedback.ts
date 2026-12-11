import { can, type Role } from '@nucleate/shared';
import type {
  FeedbackRefusal,
  NewFeedback,
  OwnFeedbackItem,
  OwnFeedbackList,
} from '@nucleate/shared/feedback';
import { and, asc, desc, eq } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { feedback } from './schema';
import { settingsForWeek } from './settings';

interface Actor {
  id: string;
  role: Role;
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
