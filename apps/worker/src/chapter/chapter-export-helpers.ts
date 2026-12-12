import { formerMemberName, type ChapterContentExport } from '@nucleate/shared/privacy-data';
import { asc, desc, eq, isNotNull, ne, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { iso, maybeIso } from './privacy-data-helpers';
import {
  auditLog,
  comments,
  eventRoles,
  events,
  eventWraps,
  feedFeedback,
  members,
  playbookVersions,
  publications,
  submissions,
} from './schema';

export type NameLookup = (memberId: string | null) => string | null;

export function groupPlaybookVersions(tx: Transaction, nameOf: NameLookup) {
  const versionsByGuide = new Map<string, ChapterContentExport['playbooks'][number]['versions']>();
  for (const row of tx
    .select()
    .from(playbookVersions)
    .orderBy(asc(playbookVersions.version))
    .all()) {
    const list = versionsByGuide.get(row.guideId) ?? [];
    list.push({
      version: row.version,
      title: row.content.title,
      category: row.content.category,
      purpose: row.content.purpose,
      body: row.content.body,
      publishedBy: nameOf(row.publication?.by ?? null),
      publishedAt: row.publication?.at ?? null,
      restoredFrom: row.publication?.restoredFrom ?? null,
    });
    versionsByGuide.set(row.guideId, list);
  }
  return versionsByGuide;
}

export function groupTaskActivity(tx: Transaction, memberNames: Map<string, string>) {
  const commentsByTask = new Map<string, ChapterContentExport['tasks'][number]['comments']>();
  for (const row of tx.select().from(comments).orderBy(asc(comments.createdAt)).all()) {
    const list = commentsByTask.get(row.taskId) ?? [];
    list.push({
      id: row.id,
      author: memberNames.get(row.memberId) ?? formerMemberName,
      body: row.body,
      viaClaude: row.viaClaude,
      createdAt: iso(row.createdAt),
      editedAt: maybeIso(row.editedAt),
    });
    commentsByTask.set(row.taskId, list);
  }

  const submissionsByTask = new Map<string, ChapterContentExport['tasks'][number]['submissions']>();
  for (const row of tx.select().from(submissions).orderBy(asc(submissions.createdAt)).all()) {
    const list = submissionsByTask.get(row.taskId) ?? [];
    list.push({
      id: row.id,
      author: memberNames.get(row.memberId) ?? formerMemberName,
      note: row.note,
      links: row.links,
      viaClaude: row.viaClaude,
      createdAt: iso(row.createdAt),
    });
    submissionsByTask.set(row.taskId, list);
  }

  return { commentsByTask, submissionsByTask };
}

export function loadPublishedEvents(
  tx: Transaction,
  memberNames: Map<string, string>,
  nameOf: NameLookup,
) {
  const publishedEvents = tx
    .select()
    .from(events)
    .where(isNotNull(events.publishedAt))
    .orderBy(asc(events.startsAt))
    .all();
  const rolesByEvent = new Map<string, { name: string; holder: string | null }[]>();
  for (const row of tx.select().from(eventRoles).all()) {
    const list = rolesByEvent.get(row.eventId) ?? [];
    list.push({ name: row.name, holder: nameOf(row.holderId) });
    rolesByEvent.set(row.eventId, list);
  }
  const wrapByEvent = new Map(
    tx
      .select()
      .from(eventWraps)
      .all()
      .map((row) => [
        row.eventId,
        {
          attended: row.attended,
          worked: row.worked,
          change: row.change,
          publishedAt: iso(row.publishedAt),
        },
      ]),
  );

  const publishedEventIds = new Set(publishedEvents.map((row) => row.id));
  const exportedEvents: ChapterContentExport['events'] = publishedEvents.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    location: row.location,
    audience: row.audience,
    owner: memberNames.get(row.ownerId) ?? formerMemberName,
    startsAt: iso(row.startsAt),
    endsAt: iso(row.endsAt),
    // Filtered by isNotNull(events.publishedAt) above.
    publishedAt: iso(row.publishedAt ?? row.startsAt),
    capacity: row.capacity,
    importedAttendance: row.importedAttendance,
    importedSignups: row.importedSignups,
    crewRoles: rolesByEvent.get(row.id) ?? [],
    wrap: wrapByEvent.get(row.id) ?? null,
  }));

  return { exportedEvents, publishedEventIds };
}

export function loadPublishedFeed(
  tx: Transaction,
  memberNames: Map<string, string>,
  now: Date,
): ChapterContentExport['feed'] {
  const publishedPosts = tx
    .select()
    .from(publications)
    .where(isNotNull(publications.publishedAt))
    .all();
  const cheersByItem = new Map<string, number>();
  const commentsByItem = new Map<string, { author: string; body: string; createdAt: string }[]>();
  for (const row of tx.select().from(feedFeedback).orderBy(asc(feedFeedback.createdAt)).all()) {
    if (row.key === 'cheer') {
      cheersByItem.set(row.itemId, (cheersByItem.get(row.itemId) ?? 0) + 1);
    } else if (row.body !== null) {
      const list = commentsByItem.get(row.itemId) ?? [];
      list.push({
        author: memberNames.get(row.memberId) ?? formerMemberName,
        body: row.body,
        createdAt: iso(row.createdAt),
      });
      commentsByItem.set(row.itemId, list);
    }
  }
  return publishedPosts.map((row) => {
    const itemId = `publication-${row.id}`;
    return {
      id: row.id,
      kind: row.kind,
      author: memberNames.get(row.memberId) ?? formerMemberName,
      title: row.title,
      body: row.body,
      // Filtered by isNotNull(publications.publishedAt) above.
      publishedAt: iso(row.publishedAt ?? now),
      cheers: cheersByItem.get(itemId) ?? 0,
      comments: commentsByItem.get(itemId) ?? [],
    };
  });
}

/** Loads the complete non-`membership-removed` audit history archive (not truncated to 100 rows). */
export function loadChapterHistory(tx: Transaction): ChapterContentExport['history'] {
  return tx
    .select({
      id: auditLog.id,
      by: members.name,
      at: auditLog.createdAt,
      kind: auditLog.kind,
    })
    .from(auditLog)
    .innerJoin(members, eq(members.id, auditLog.memberId))
    .where(ne(auditLog.kind, 'membership-removed'))
    .orderBy(desc(sql`${auditLog}.rowid`))
    .all()
    .map((entry) => ({
      id: entry.id,
      by: entry.by || formerMemberName,
      at: iso(entry.at),
      kind: entry.kind,
    }));
}
