import { can, type Role } from '@nucleate/shared';
import {
  findRelease,
  formatReleaseEmail,
  releases,
  type ReleaseEmailPreview,
  type ReleasePreference,
  type ReleaseRefusal,
  type ReleasesList,
  type ReleaseSendRecord,
} from '@nucleate/shared/releases';
import { and, eq, isNotNull, sql } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { auditLog, members, releaseNoteOptIns, releaseNoteSends } from './schema';
import { nameKept } from './settings';

export interface ReleaseActor {
  id: string;
  name: string;
  role: Role;
}

export interface PreparedReleaseSend {
  sent: ReleaseSendRecord;
  email: ReturnType<typeof formatReleaseEmail>;
  recipients: { memberId: string; email: string }[];
  auditId: string;
}

function sendRecordFor(tx: Transaction, version: string): ReleaseSendRecord | null {
  const row = tx
    .select({
      version: releaseNoteSends.version,
      sentAt: releaseNoteSends.sentAt,
      recipientCount: releaseNoteSends.recipientCount,
      sentByName: members.name,
    })
    .from(releaseNoteSends)
    .leftJoin(members, eq(releaseNoteSends.sentByMemberId, members.id))
    .where(eq(releaseNoteSends.version, version))
    .get();
  if (!row) return null;
  const senderName = (row.sentByName ?? '').trim();
  return {
    version: row.version,
    sentAt: row.sentAt.toISOString(),
    sentByName: senderName || 'Former member',
    recipientCount: row.recipientCount,
  };
}

/** Lists all releases newest first, with the member's opt-in state and (for leads) chapter send history. */
export function releasesFor(tx: Transaction, actor: ReleaseActor): ReleasesList {
  const optIn = tx
    .select({ memberId: releaseNoteOptIns.memberId })
    .from(releaseNoteOptIns)
    .where(eq(releaseNoteOptIns.memberId, actor.id))
    .get();
  const canSend = can(actor, 'send-release-notes');
  const sentByVersion = new Map<string, ReleaseSendRecord>();
  if (canSend) {
    const rows = tx
      .select({
        version: releaseNoteSends.version,
        sentAt: releaseNoteSends.sentAt,
        recipientCount: releaseNoteSends.recipientCount,
        sentByName: members.name,
      })
      .from(releaseNoteSends)
      .leftJoin(members, eq(releaseNoteSends.sentByMemberId, members.id))
      .all();
    for (const row of rows) {
      const senderName = (row.sentByName ?? '').trim();
      sentByVersion.set(row.version, {
        version: row.version,
        sentAt: row.sentAt.toISOString(),
        sentByName: senderName || 'Former member',
        recipientCount: row.recipientCount,
      });
    }
  }
  return {
    releases: releases.map((release) => ({
      ...release,
      changes: [...release.changes],
      sent: canSend ? (sentByVersion.get(release.version) ?? null) : null,
    })),
    optedIn: Boolean(optIn),
    canSend,
  };
}

/** Reads the signed-in member's release notes email opt-in preference (default OFF). */
export function releasePreferenceFor(tx: Transaction, actor: ReleaseActor): ReleasePreference {
  const row = tx
    .select({ memberId: releaseNoteOptIns.memberId })
    .from(releaseNoteOptIns)
    .where(eq(releaseNoteOptIns.memberId, actor.id))
    .get();
  return { optedIn: Boolean(row) };
}

/** Sets the signed-in member's release notes email opt-in preference. */
export function setReleasePreference(
  tx: Transaction,
  actor: ReleaseActor,
  optedIn: boolean,
  now: Date,
): ReleasePreference {
  if (optedIn) {
    tx.insert(releaseNoteOptIns)
      .values({ memberId: actor.id, updatedAt: now })
      .onConflictDoUpdate({
        target: releaseNoteOptIns.memberId,
        set: { updatedAt: now },
      })
      .run();
  } else {
    tx.delete(releaseNoteOptIns).where(eq(releaseNoteOptIns.memberId, actor.id)).run();
  }
  return { optedIn };
}

/** Active, non-paused members in this chapter who opted in and have a contact email. */
function activeOptedInRecipients(tx: Transaction): { memberId: string; email: string }[] {
  const rows = tx
    .select({
      memberId: members.id,
      email: members.email,
    })
    .from(releaseNoteOptIns)
    .innerJoin(members, eq(releaseNoteOptIns.memberId, members.id))
    .where(
      and(
        eq(members.status, 'active'),
        isNotNull(members.email),
        sql`length(trim(${members.email})) > 0`,
      ),
    )
    .all();
  return rows.flatMap(({ memberId, email }) =>
    email && email.trim().length > 0 ? [{ memberId, email: email.trim() }] : [],
  );
}

/**
 * Builds a lead-only email preview for one release: subject, plain-English body, and recipient count.
 * Never returns member email addresses or member lists.
 */
export function releasePreviewFor(
  tx: Transaction,
  actor: ReleaseActor,
  version: string,
  chapterName: string,
): ReleaseEmailPreview | 'not-allowed' | undefined {
  if (!can(actor, 'send-release-notes')) return 'not-allowed';
  const release = findRelease(version);
  if (!release) return undefined;
  const recipients = activeOptedInRecipients(tx);
  const formatted = formatReleaseEmail(release, nameKept(tx) ?? chapterName);
  return {
    version: release.version,
    ...formatted,
    recipientCount: recipients.length,
    alreadySent: sendRecordFor(tx, release.version),
  };
}

/**
 * Records a lead-confirmed release notes send in the chapter store and audit log, returning the
 * active opted-in recipients for server-side outbox delivery (never returned over HTTP).
 */
export function sendReleaseNotes(
  tx: Transaction,
  actor: ReleaseActor,
  version: string,
  chapterName: string,
  now: Date,
): PreparedReleaseSend | ReleaseRefusal | 'not-allowed' | undefined {
  if (!can(actor, 'send-release-notes')) return 'not-allowed';
  const release = findRelease(version);
  if (!release) return undefined;
  if (sendRecordFor(tx, release.version)) return { refused: 'alreadySent' };
  const recipients = activeOptedInRecipients(tx);
  if (recipients.length === 0) return { refused: 'noRecipients' };

  tx.insert(releaseNoteSends)
    .values({
      version: release.version,
      sentByMemberId: actor.id,
      recipientCount: recipients.length,
      sentAt: now,
    })
    .run();

  const auditId = crypto.randomUUID();
  tx.insert(auditLog)
    .values({
      id: auditId,
      memberId: actor.id,
      kind: 'release-notes-sent',
      detail: { version: release.version, recipientCount: recipients.length },
      createdAt: now,
    })
    .run();

  return {
    sent: {
      version: release.version,
      sentAt: now.toISOString(),
      sentByName: actor.name.trim() || 'Chapter lead',
      recipientCount: recipients.length,
    },
    email: formatReleaseEmail(release, nameKept(tx) ?? chapterName),
    recipients,
    auditId,
  };
}

/** Rolls back a release notes send record and its audit row when zero emails were delivered. */
export function rollbackReleaseSend(tx: Transaction, version: string, auditId: string): void {
  tx.delete(releaseNoteSends).where(eq(releaseNoteSends.version, version)).run();
  tx.delete(auditLog).where(eq(auditLog.id, auditId)).run();
}
