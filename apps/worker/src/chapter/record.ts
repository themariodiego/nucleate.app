import { can } from '@nucleate/shared';
import type { OwnRecord, RecordEntryChange, SharedRecord } from '@nucleate/shared/record';
import { and, asc, desc, eq, ne } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive, shownMembers } from './members';
import { chapterDetails, entriesFor, type RecordMember as Member } from './record-entries';
import { members, recordEntries, recordShares } from './schema';

// A member's own contribution record (story 9.1): private by default, editable and hideable by
// the member, and shareable with specific active leads of the chapter (`can(..., 'view-record')`).

/** A member's own Growth record page payload: entries, chapter leads to share with, and records shared with them. */
export function ownRecordFor(
  tx: Transaction,
  actor: Member,
  fallbackChapterName: string,
): OwnRecord {
  const { chapterName, timeZone } = chapterDetails(tx, fallbackChapterName, actor);
  const entries = entriesFor(tx, actor, chapterName);

  const activeLeads = tx
    .select({ id: members.id })
    .from(members)
    .where(and(isActive, eq(members.role, 'lead'), ne(members.name, ''), ne(members.id, actor.id)))
    .orderBy(asc(members.name), asc(members.id))
    .all();

  const myShareIds = new Set(
    tx
      .select({ leadId: recordShares.leadId })
      .from(recordShares)
      .where(eq(recordShares.memberId, actor.id))
      .all()
      .map((row) => row.leadId),
  );

  // Only an active lead receives records shared with them.
  const sharedRows =
    actor.role === 'lead'
      ? tx
          .select({ memberId: recordShares.memberId, createdAt: recordShares.createdAt })
          .from(recordShares)
          .innerJoin(
            members,
            and(eq(members.id, recordShares.memberId), isActive, ne(members.name, '')),
          )
          .where(eq(recordShares.leadId, actor.id))
          .orderBy(desc(recordShares.createdAt), asc(members.name))
          .all()
      : [];

  const shown = shownMembers(tx, [
    ...activeLeads.map((lead) => lead.id),
    ...sharedRows.map((row) => row.memberId),
  ]);

  return {
    memberId: actor.id,
    memberName: actor.name || (actor.email ?? ''),
    chapterName,
    timeZone,
    entries,
    leads: activeLeads.map(({ id }) => ({
      ...(shown.get(id) ?? { id, name: '', photo: null }),
      shared: myShareIds.has(id),
    })),
    sharedWithMe: sharedRows.map(({ memberId, createdAt }) => ({
      ...(shown.get(memberId) ?? { id: memberId, name: '', photo: null }),
      sharedAt: createdAt.toISOString(),
    })),
  };
}

/** Rewrites or hides one line in the member's own record. Returns `undefined` if the key does not belong to them. */
export function updateRecordEntry(
  tx: Transaction,
  actor: Member,
  fallbackChapterName: string,
  change: RecordEntryChange,
  now: Date,
): OwnRecord | undefined {
  const { chapterName } = chapterDetails(tx, fallbackChapterName, actor);
  const current = entriesFor(tx, actor, chapterName);
  const target = current.find((entry) => entry.key === change.key);
  if (!target) return undefined;

  const nextCustom = change.text !== undefined ? change.text : target.custom;
  const nextHidden = change.hidden ?? target.hidden;

  if (nextCustom === null && !nextHidden) {
    tx.delete(recordEntries)
      .where(and(eq(recordEntries.memberId, actor.id), eq(recordEntries.entryKey, change.key)))
      .run();
  } else {
    tx.insert(recordEntries)
      .values({
        memberId: actor.id,
        entryKey: change.key,
        customText: nextCustom,
        hidden: nextHidden,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [recordEntries.memberId, recordEntries.entryKey],
        set: { customText: nextCustom, hidden: nextHidden, updatedAt: now },
      })
      .run();
  }
  return ownRecordFor(tx, actor, fallbackChapterName);
}

/** Shares or stops sharing the member's record with a specific lead in this chapter. */
export function setRecordShare(
  tx: Transaction,
  actor: Member,
  fallbackChapterName: string,
  leadId: string,
  shared: boolean,
  now: Date,
): OwnRecord | undefined {
  const target = tx.select().from(members).where(eq(members.id, leadId)).get();
  if (!target) return undefined;

  if (shared) {
    if (
      target.id === actor.id ||
      target.status !== 'active' ||
      target.role !== 'lead' ||
      !target.name
    ) {
      return undefined;
    }
    tx.insert(recordShares)
      .values({ memberId: actor.id, leadId: target.id, createdAt: now })
      .onConflictDoNothing()
      .run();
  } else {
    tx.delete(recordShares)
      .where(and(eq(recordShares.memberId, actor.id), eq(recordShares.leadId, target.id)))
      .run();
  }
  return ownRecordFor(tx, actor, fallbackChapterName);
}

/**
 * Reads a member's shared record for a lead whom they shared it with (or for the member
 * themselves), checked through `can(..., 'view-record')`. Returns `undefined` (404) otherwise so
 * nothing is disclosed. Never returns hidden lines or original pre-rewrite wording.
 */
export function sharedRecordFor(
  tx: Transaction,
  actor: Member,
  targetMemberId: string,
  fallbackChapterName: string,
): SharedRecord | undefined {
  const owner = tx
    .select()
    .from(members)
    .where(and(eq(members.id, targetMemberId), isActive, ne(members.name, '')))
    .get();
  if (!owner) return undefined;

  const shareRow = tx
    .select({ memberId: recordShares.memberId })
    .from(recordShares)
    .where(and(eq(recordShares.memberId, owner.id), eq(recordShares.leadId, actor.id)))
    .get();

  if (
    !can(actor, 'view-record', {
      recordOwner: owner.id,
      sharedWithAsker: Boolean(shareRow),
    })
  ) {
    return undefined;
  }

  const { chapterName, timeZone } = chapterDetails(tx, fallbackChapterName, actor);
  const visible = entriesFor(tx, owner, chapterName)
    .filter((entry) => !entry.hidden)
    .map(({ key, kind, text, at }) => ({ key, kind, text, at }));
  const shown = shownMembers(tx, [owner.id]).get(owner.id) ?? {
    id: owner.id,
    name: owner.name,
    photo: null,
  };

  return {
    memberId: actor.id,
    owner: shown,
    chapterName,
    timeZone,
    entries: visible,
  };
}
