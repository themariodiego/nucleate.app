import type { Feed, FeedItem, Publication } from '@nucleate/shared';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { shownMember, shownMembers } from './members';
import { publications } from './schema';
import { awardsFor } from './xp';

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

/** The source tables stay authoritative, including for approvals and joins that predate the feed. */
export function feedFor(tx: Transaction, actor: string, before?: string): Feed {
  const [time, key] = before?.split('|') ?? [];
  const boundary = before ? sql`WHERE (at, id) < (${Number(time)}, ${key})` : sql``;
  const rows = tx.all<Row>(sql`
    SELECT * FROM (
      SELECT 'task-' || x.id AS id, 'task' AS kind, x.member_id AS member,
        x.created_at AS at, t.id AS target, t.title AS title, x.amount AS xp
      FROM xp_ledger x JOIN tasks t ON t.id = x.task_id WHERE x.kind = 'task-approved'
      UNION ALL
      SELECT 'member-' || id, 'member', id, created_at, id, name, 0
      FROM members WHERE status = 'active' AND name != ''
      UNION ALL
      SELECT 'publication-' || id, kind, member_id, published_at, id, title, 0
      FROM publications WHERE published_at IS NOT NULL
    ) ${boundary} ORDER BY at DESC, id DESC LIMIT ${pageSize + 1}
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
    const entry = { id: row.id, by, at: new Date(row.at).toISOString() };
    const subject = { id: row.target, title: row.title };
    return row.kind === 'task'
      ? { ...entry, kind: row.kind, task: subject, xp: row.xp }
      : { ...entry, kind: row.kind, subject };
  });
  const last = visible.at(-1);
  return {
    ...awardsFor(tx, actor),
    items,
    next: rows.length > pageSize && last ? `${last.at}|${last.id}` : null,
  };
}

/** Both the list and direct addresses show only explicitly shared or published records. */
export function publicationFor(tx: Transaction, id: string): Publication | undefined {
  const row = tx
    .select()
    .from(publications)
    .where(and(eq(publications.id, id), isNotNull(publications.publishedAt)))
    .get();
  if (!row?.publishedAt) return undefined;
  const by = shownMember(tx, row.memberId);
  if (!by) return undefined;
  return {
    id,
    title: row.title,
    body: row.body,
    kind: row.kind,
    at: row.publishedAt.toISOString(),
    by,
  };
}
