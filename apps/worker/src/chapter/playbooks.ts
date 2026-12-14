import {
  reviewDueAt,
  type GuideChange,
  type GuideContent,
  type GuidePublication,
  type Playbook,
  type Notifications,
} from '@nucleate/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive } from './members';
import { members, playbooks, playbookVersions, playbookSuggestions as suggestions } from './schema';
import { enqueueSlackUpdate } from './slack';

type Member = typeof members.$inferSelect;
type Guide = typeof playbooks.$inferSelect;
const contentOf = ({ title, purpose, category, body }: GuideContent) => ({
  title,
  purpose,
  category,
  body,
});
const sameWords = (a: GuideContent, b: GuideContent) =>
  a.title === b.title && a.purpose === b.purpose && a.category === b.category && a.body === b.body;
const find = (tx: Transaction, id: string) =>
  tx.select().from(playbooks).where(eq(playbooks.id, id)).get();
const versionOf = (guide: Guide) => ({ ...contentOf(guide), version: guide.version });

export function publishedGuides(tx: Transaction, actor: Member): Playbook[] {
  return tx
    .select({ guide: playbooks, owner: members.name, active: members.status })
    .from(playbooks)
    .leftJoin(members, eq(playbooks.ownerId, members.id))
    .orderBy(playbooks.title)
    .all()
    .map(({ guide, owner, active }) => {
      // The chapter's leads look after starter guides and guides whose owner has left.
      const mine = active === 'active' ? guide.ownerId === actor.id : actor.role === 'lead';
      return {
        id: guide.id,
        ...versionOf(guide),
        owner: active === 'active' ? owner : null,
        reviewedAt: guide.reviewedAt?.toISOString() ?? null,
        reviewDue: mine ? reviewDueAt(guide.reviewedAt ?? guide.createdAt) : null,
      };
    });
}

export function versionsOf(tx: Transaction, id: string) {
  const guide = find(tx, id);
  if (!guide) return;
  const older = tx
    .select()
    .from(playbookVersions)
    .where(eq(playbookVersions.guideId, id))
    .orderBy(playbookVersions.version)
    .all();
  return [
    ...older.map(({ content, version, publication }) => ({ ...content, version, publication })),
    { ...versionOf(guide), publication: guide.publication },
  ];
}

export function createGuide(
  tx: Transaction,
  actor: Member,
  id: string,
  content: GuideContent,
  now: Date,
) {
  const prior = find(tx, id);
  if (prior)
    return prior.ownerId === actor.id && prior.version === 1 && sameWords(prior, content)
      ? 'saved'
      : 'conflict';
  tx.insert(playbooks)
    .values({
      id,
      ...content,
      ownerId: actor.id,
      createdAt: now,
      reviewedAt: now,
      publication: { by: actor.id, at: now.toISOString(), restoredFrom: null },
    })
    .run();
  enqueueSlackUpdate(
    tx,
    'playbookPublished',
    `New playbook published: “${content.title}” (${actor.name || 'A chapter lead'}).`,
    now,
  );
  return 'saved';
}

export function reviseGuide(
  tx: Transaction,
  actor: Member,
  id: string,
  change: GuideChange,
  now: Date,
) {
  const guide = find(tx, id);
  if (!guide) return 'missing';
  const content =
    'content' in change
      ? change.content
      : tx
          .select()
          .from(playbookVersions)
          .where(
            and(eq(playbookVersions.guideId, id), eq(playbookVersions.version, change.restore)),
          )
          .get()?.content;
  if (!content) return 'missing';
  const publication: GuidePublication = {
    by: actor.id,
    at: now.toISOString(),
    restoredFrom: 'restore' in change ? change.restore : null,
  };
  if (guide.version !== change.base)
    return guide.version === change.base + 1 &&
      guide.publication?.by === actor.id &&
      guide.publication.restoredFrom === publication.restoredFrom &&
      sameWords(guide, content)
      ? 'saved'
      : 'conflict';
  tx.insert(playbookVersions)
    .values({
      guideId: id,
      version: guide.version,
      content: contentOf(guide),
      publication: guide.publication,
    })
    .run();
  tx.update(playbooks)
    .set({ ...content, reviewedAt: now, version: guide.version + 1, publication })
    .where(eq(playbooks.id, id))
    .run();
  enqueueSlackUpdate(
    tx,
    'playbookPublished',
    `Playbook updated: “${content.title}” (${actor.name || 'A chapter lead'}).`,
    now,
  );
  return 'saved';
}

export function suggest(
  tx: Transaction,
  actor: Member,
  guideId: string,
  id: string,
  body: string,
  now: Date,
) {
  const guide = find(tx, guideId);
  if (!guide) return { status: 'missing' as const, recipients: [] };
  const existing = tx.select().from(suggestions).where(eq(suggestions.id, id)).get();
  if (existing)
    return {
      status:
        existing.guideId === guideId && existing.body === body && existing.byId === actor.id
          ? ('saved' as const)
          : ('conflict' as const),
      recipients: [],
    };
  const owner =
    guide.ownerId &&
    tx
      .select()
      .from(members)
      .where(and(eq(members.id, guide.ownerId), isActive))
      .get();
  const recipients = owner
    ? [owner]
    : tx
        .select()
        .from(members)
        .where(and(eq(members.role, 'lead'), isActive))
        .all();
  for (const recipient of recipients) {
    tx.insert(suggestions)
      .values({ id, guideId, recipient: recipient.id, byId: actor.id, body, createdAt: now })
      .run();
  }
  return { status: 'saved' as const, recipients: recipients.map((r) => r.id) };
}

export function suggestionsFor(tx: Transaction, actor: Member, guideId: string) {
  if (!find(tx, guideId)) return;
  return tx
    .select({ id: suggestions.id, body: suggestions.body, by: members.name })
    .from(suggestions)
    .innerJoin(members, eq(members.id, suggestions.byId))
    .where(and(eq(suggestions.guideId, guideId), eq(suggestions.recipient, actor.id)))
    .orderBy(desc(suggestions.createdAt), desc(suggestions.id))
    .all();
}

export function suggestionNotices(
  tx: Transaction,
  recipient: string,
  limit: number,
  unread: boolean,
): Notifications['notifications'] {
  return tx
    .select({
      id: suggestions.id,
      guideId: playbooks.id,
      title: playbooks.title,
      by: members.name,
      at: suggestions.createdAt,
    })
    .from(suggestions)
    .innerJoin(playbooks, eq(playbooks.id, suggestions.guideId))
    .innerJoin(members, eq(members.id, suggestions.byId))
    .where(
      and(eq(suggestions.recipient, recipient), unread ? eq(suggestions.read, false) : undefined),
    )
    .orderBy(desc(suggestions.createdAt), desc(suggestions.id))
    .limit(limit)
    .all()
    .map((row) => ({
      id: 'guide:' + row.id,
      kind: 'suggestion',
      by: row.by,
      at: row.at.toISOString(),
      subject: { kind: 'playbook', id: row.guideId, title: row.title },
    }));
}
