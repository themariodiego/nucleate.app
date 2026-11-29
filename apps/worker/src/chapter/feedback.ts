import type { FeedItem, Notifications } from '@nucleate/shared';
import { and, eq, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { feedSources } from './feed';
import { feedFeedback } from './schema';

export type FeedbackAction = 'read' | { on: boolean } | { id: string; body: string };

/** Resolve the published item inside the same transaction that reads or changes its feedback. */
export function feedbackFor(
  tx: Transaction,
  memberId: string,
  itemId: string,
  action: FeedbackAction,
  now: Date,
) {
  if (!tx.get(sql`SELECT 1 FROM ${feedSources} WHERE id = ${itemId}`)) return undefined;
  if (action !== 'read') {
    const cheering = 'on' in action;
    const key = cheering ? 'cheer' : action.id;
    const mine = and(
      eq(feedFeedback.itemId, itemId),
      eq(feedFeedback.memberId, memberId),
      eq(feedFeedback.key, key),
    );
    if (cheering && !action.on) tx.delete(feedFeedback).where(mine).run();
    else
      tx.insert(feedFeedback)
        .values({
          itemId,
          memberId,
          key,
          body: cheering ? null : action.body,
          createdAt: now,
        })
        .onConflictDoNothing()
        .run();
    if (cheering) {
      const { count } = tx.get<{ count: number }>(sql`SELECT count(*) AS count FROM feed_feedback
        WHERE item_id = ${itemId} AND body IS NULL`);
      return { cheers: count, cheered: action.on };
    }
  }
  return tx.all<{ id: string; by: string; body: string }>(sql`
    SELECT f.member_id || ':' || f.key AS id, m.name AS "by", f.body
    FROM feed_feedback f JOIN members m ON m.id = f.member_id
    WHERE f.item_id = ${itemId} AND f.body IS NOT NULL ORDER BY f.created_at, f.rowid`);
}

/** One current notification per visible item with feedback from someone other than its author. */
export function feedbackNotices(
  tx: Transaction,
  member: string,
  limit: number,
): Notifications['notifications'] {
  const rows = tx.all<{
    id: string;
    kind: FeedItem['kind'];
    target: string;
    title: string;
    cheers: number;
    comments: number;
    at: number;
  }>(sql`
    SELECT s.id, s.kind, s.target, s.title, count(*) - count(f.body) AS cheers,
      count(f.body) AS comments, max(f.created_at) AS at
    FROM ${feedSources} s JOIN feed_feedback f ON f.item_id = s.id
    WHERE s.member = ${member} AND f.member_id != ${member}
    GROUP BY s.id ORDER BY at DESC, s.id DESC LIMIT ${limit}`);
  return rows.map(({ id, kind, target, title, at, cheers, comments }) => ({
    id: 'feed:' + id,
    kind: 'feed',
    at: new Date(at).toISOString(),
    subject: { kind, id: target, title },
    cheers,
    comments,
  }));
}
