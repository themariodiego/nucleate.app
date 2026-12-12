import { can, isOffBoard } from '@nucleate/shared';
import {
  classifyFileLink,
  type FileLinkRefusal,
  type FileLinks,
  type FileLinkTargetKind,
  type NewFileLink,
  type UpdateFileLink,
} from '@nucleate/shared/file-links';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { events, fileLinks, members, playbooks, tasks } from './schema';

type Member = typeof members.$inferSelect;

interface TargetAccess {
  kind: FileLinkTargetKind;
  id: string;
  eventOwnerId: string | null;
}

export type FileLinksAnswer =
  FileLinks | { refused: FileLinkRefusal } | 'member-changed' | 'not-allowed' | undefined;

/**
 * Resolves a task, playbook or event if it exists in this chapter store and is visible to `actor`.
 * Returns `undefined` when missing or invisible (e.g. another member's draft task or unpublished event)
 * so every caller responds with 404 and discloses nothing.
 */
function findVisibleTarget(
  tx: Transaction,
  actor: Member,
  targetKind: FileLinkTargetKind,
  targetId: string,
): TargetAccess | undefined {
  if (targetKind === 'task') {
    const row = tx.select().from(tasks).where(eq(tasks.id, targetId)).get();
    if (!row) return undefined;
    const visible =
      !isOffBoard(row.state) || can(actor, 'publish-tasks') || row.suggestedBy === actor.id;
    return visible ? { kind: 'task', id: row.id, eventOwnerId: null } : undefined;
  }
  if (targetKind === 'playbook') {
    const row = tx
      .select({ id: playbooks.id })
      .from(playbooks)
      .where(eq(playbooks.id, targetId))
      .get();
    return row ? { kind: 'playbook', id: row.id, eventOwnerId: null } : undefined;
  }
  const row = tx
    .select({ id: events.id, ownerId: events.ownerId })
    .from(events)
    .where(and(eq(events.id, targetId), isNotNull(events.publishedAt)))
    .get();
  return row ? { kind: 'event', id: row.id, eventOwnerId: row.ownerId } : undefined;
}

/** Leads, coordinators, the member who attached the link, and an event's owner may edit or remove it. */
function canManageLink(
  actor: Member,
  addedByMemberId: string | null,
  target: TargetAccess,
): boolean {
  return (
    can(actor, 'manage-file-links', { author: addedByMemberId ?? '' }) ||
    (target.eventOwnerId !== null &&
      can(actor, 'manage-event-crew', { owner: target.eventOwnerId }))
  );
}

function listForTarget(tx: Transaction, actor: Member, target: TargetAccess): FileLinks {
  const rows = tx
    .select({ link: fileLinks, authorName: members.name })
    .from(fileLinks)
    .leftJoin(members, eq(fileLinks.addedByMemberId, members.id))
    .where(and(eq(fileLinks.targetKind, target.kind), eq(fileLinks.targetId, target.id)))
    .orderBy(fileLinks.createdAt, sql`${fileLinks}.rowid`)
    .all();

  return {
    memberId: actor.id,
    links: rows.map(({ link, authorName }) => ({
      id: link.id,
      targetKind: link.targetKind,
      targetId: link.targetId,
      url: link.url,
      title: link.title,
      kind: classifyFileLink(link.url),
      addedBy:
        link.addedByMemberId !== null && authorName !== null
          ? { id: link.addedByMemberId, name: authorName }
          : null,
      canEdit: canManageLink(actor, link.addedByMemberId, target),
      createdAt: link.createdAt.toISOString(),
      updatedAt: link.updatedAt.toISOString(),
    })),
  };
}

/** Reads attached links for a visible task, playbook or event. */
export function fileLinksFor(
  tx: Transaction,
  actor: Member,
  targetKind: FileLinkTargetKind,
  targetId: string,
): FileLinks | undefined {
  const target = findVisibleTarget(tx, actor, targetKind, targetId);
  if (!target) return undefined;
  return listForTarget(tx, actor, target);
}

/** Attaches a validated http(s) link to a visible task, playbook or event, idempotently per member+clientId. */
export function attachFileLink(
  tx: Transaction,
  actor: Member,
  targetKind: FileLinkTargetKind,
  targetId: string,
  input: NewFileLink,
  now: Date,
): FileLinksAnswer {
  const target = findVisibleTarget(tx, actor, targetKind, targetId);
  if (!target) return undefined;
  if (!can(actor, 'attach-file-links')) return 'not-allowed';

  const existing = tx
    .select()
    .from(fileLinks)
    .where(and(eq(fileLinks.addedByMemberId, actor.id), eq(fileLinks.clientId, input.clientId)))
    .get();
  if (existing) {
    const same =
      existing.targetKind === target.kind &&
      existing.targetId === target.id &&
      existing.url === input.url &&
      existing.title === input.title;
    return same ? listForTarget(tx, actor, target) : { refused: 'changed' };
  }

  tx.insert(fileLinks)
    .values({
      id: crypto.randomUUID(),
      targetKind: target.kind,
      targetId: target.id,
      url: input.url,
      title: input.title,
      addedByMemberId: actor.id,
      clientId: input.clientId,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return listForTarget(tx, actor, target);
}

/** Renames an attached link's title in place, verifying target visibility and manage permission. */
export function renameFileLink(
  tx: Transaction,
  actor: Member,
  linkId: string,
  input: UpdateFileLink,
  now: Date,
): FileLinksAnswer {
  const row = tx.select().from(fileLinks).where(eq(fileLinks.id, linkId)).get();
  if (!row) return undefined;
  const target = findVisibleTarget(tx, actor, row.targetKind, row.targetId);
  if (!target) return undefined;
  if (!canManageLink(actor, row.addedByMemberId, target)) return 'not-allowed';

  tx.update(fileLinks)
    .set({ title: input.title, updatedAt: now })
    .where(eq(fileLinks.id, linkId))
    .run();

  return listForTarget(tx, actor, target);
}

/** Removes an attached link, verifying target visibility and manage permission. */
export function removeFileLink(tx: Transaction, actor: Member, linkId: string): FileLinksAnswer {
  const row = tx.select().from(fileLinks).where(eq(fileLinks.id, linkId)).get();
  if (!row) return undefined;
  const target = findVisibleTarget(tx, actor, row.targetKind, row.targetId);
  if (!target) return undefined;
  if (!canManageLink(actor, row.addedByMemberId, target)) return 'not-allowed';

  tx.delete(fileLinks).where(eq(fileLinks.id, linkId)).run();
  return listForTarget(tx, actor, target);
}

/** Clears authorship on member removal while preserving shared task, playbook and event links. */
export function clearFileLinkAuthor(tx: Transaction, memberId: string): void {
  tx.update(fileLinks)
    .set({ addedByMemberId: null })
    .where(eq(fileLinks.addedByMemberId, memberId))
    .run();
}

/** Removes all links attached to a deleted task, playbook or event. */
export function deleteLinksForTarget(
  tx: Transaction,
  targetKind: FileLinkTargetKind,
  targetId: string,
): void {
  tx.delete(fileLinks)
    .where(and(eq(fileLinks.targetKind, targetKind), eq(fileLinks.targetId, targetId)))
    .run();
}
