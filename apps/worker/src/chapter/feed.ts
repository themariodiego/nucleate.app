import type { FeedPage, FeedItem, Publication } from '@nucleate/shared';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { sharedMinutes } from './focus';
import { shownMember, shownMembers } from './members';
import { events, publications } from './schema';

const pageSize = 8;

interface Row {
  id: string;
  kind: FeedItem['kind'];
  member: string;
  at: number;
  target: string;
  title: string;
  xp: number;
}

/** Every reader and writer uses the same published sources and stable item keys. */
export const feedSources = sql`(
      SELECT 'task-' || x.id AS id, 'task' AS kind, x.member_id AS member,
        x.created_at AS at, t.id AS target, t.title AS title, x.amount AS xp
      FROM xp_ledger x JOIN tasks t ON t.id = x.task_id WHERE x.kind = 'task-approved'
      UNION ALL
      SELECT 'onboarding-' || x.id, 'onboarding', m.id, x.created_at, m.id, m.name, x.amount
      FROM xp_ledger x JOIN members m ON m.id = x.member_id WHERE x.kind = 'onboarding'
      UNION ALL
      SELECT 'member-' || id, 'member', id, created_at, id, name, 0
      FROM members WHERE status = 'active' AND name != ''
      UNION ALL
      SELECT 'publication-' || id, kind, member_id, published_at, id, title, 0
      FROM publications WHERE published_at IS NOT NULL
      UNION ALL
      SELECT 'wrap-' || e.id, 'wrap-up', e.owner_id, w.published_at, e.id, e.title, 0
      FROM event_wraps w JOIN events e ON e.id = w.event_id
    )`;

export function feedFor(tx: Transaction, member: string, before?: string): FeedPage {
  const [time, key] = before?.split('|') ?? [];
  const boundary = before ? sql`WHERE (at, id) < (${Number(time)}, ${key})` : sql``;
  const rows = tx.all<Row & { cheers: number; mine: number; comments: number }>(sql`
    SELECT page.*,
      (SELECT count(*) FROM feed_feedback WHERE item_id = page.id AND body IS NULL) AS cheers,
      EXISTS(SELECT 1 FROM feed_feedback WHERE item_id = page.id AND member_id = ${member} AND key = 'cheer') AS mine,
      (SELECT count(body) FROM feed_feedback WHERE item_id = page.id) AS comments
    FROM (SELECT * FROM ${feedSources} ${boundary} ORDER BY at DESC, id DESC LIMIT ${pageSize + 1}) page
    ORDER BY at DESC, id DESC
  `);
  const visible = rows.slice(0, pageSize);
  const names = shownMembers(
    tx,
    visible.map((row) => row.member),
  );
  const items = visible.map((row): FeedItem => {
    // All three sources reference an existing member, in this same transaction.
    const by = names.get(row.member);
    if (!by) throw new Error('A feed entry names a missing member.');
    const feedback = { cheers: row.cheers, cheered: Boolean(row.mine), comments: row.comments };
    const entry = {
      id: row.id,
      by,
      at: new Date(row.at).toISOString(),
      ...((row.cheers || row.comments) && { feedback }),
    };
    const subject = { id: row.target, title: row.title };
    return row.kind === 'task'
      ? { ...entry, kind: row.kind, task: subject, xp: row.xp }
      : { ...entry, kind: row.kind, subject };
  });
  const last = visible.at(-1);
  return {
    items,
    next: rows.length > pageSize && last ? `${last.at}|${last.id}` : null,
  };
}

/** Both the list and direct addresses show only explicitly shared or published records. */
export function publicationFor(
  tx: Transaction,
  id: string,
  viewerId: string,
): Publication | undefined {
  const row = tx
    .select()
    .from(publications)
    .where(and(eq(publications.id, id), isNotNull(publications.publishedAt)))
    .get();
  if (!row?.publishedAt) return undefined;
  const by = shownMember(tx, row.memberId);
  if (!by) return undefined;
  const minutes = row.kind === 'session' ? sharedMinutes(tx, id) : undefined;
  return {
    id,
    viewerId,
    title: row.title,
    body: row.body,
    kind: row.kind,
    at: row.publishedAt.toISOString(),
    ...(row.kind === 'event' &&
      tx
        .select({ id: events.id })
        .from(events)
        .where(and(eq(events.id, id), isNotNull(events.publishedAt)))
        .get() && { scheduled: true as const }),
    ...(minutes !== undefined && { minutes }),
    by,
  };
}
