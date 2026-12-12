import {
  can,
  dateIn,
  firstInstantOfDate,
  momentOf,
  type InviteRefused,
  type Role,
} from '@nucleate/shared';
import type {
  ImportContext,
  ImportEventsRefused,
  ImportPastEventRow,
  ImportPastEvents,
  ImportPastEventsResult,
  ImportRequestChanged,
  PreviewMembersImportResult,
} from '@nucleate/shared/imports';
import { and, eq, ne } from 'drizzle-orm';
import { hashOf } from '../auth/session';
import type { Transaction } from './chapter-store';
import {
  auditLog,
  events,
  importRequests,
  invitations,
  members,
  type ImportRequestResult,
} from './schema';
import { nameKept, settingsForWeek } from './settings';

type MemberRow = typeof members.$inferSelect;

export interface MemberImportCandidate {
  email: string;
  role: Role;
  userId: string | undefined;
}

export type CommitMembersImportResult =
  | {
      memberId: string;
      invitedCount: number;
      invited: (typeof invitations.$inferSelect)[];
      auditId: string | null;
      replayed: boolean;
    }
  | InviteRefused
  | ImportRequestChanged;

/** Canonical SHA-256 fingerprint of a members import payload (stores no emails). */
export function membersImportFingerprint(
  people: Pick<MemberImportCandidate, 'email' | 'role'>[],
): Promise<string> {
  const canonical = [...people]
    .sort((a, b) => (a.email < b.email ? -1 : a.email > b.email ? 1 : 0))
    .map(({ email, role }) => [email, role]);
  return hashOf(JSON.stringify(canonical));
}

/** Canonical SHA-256 fingerprint of a past-events import payload. */
export function eventsImportFingerprint(rows: ImportPastEventRow[]): Promise<string> {
  const canonical = rows.map(({ title, date, attendance, signups, location, description }) => [
    title,
    date,
    attendance,
    signups ?? null,
    location,
    description,
  ]);
  return hashOf(JSON.stringify(canonical));
}

/** Chapter context needed by the Import screen: chapter name, time zone, and today on its calendar. */
export function importContextFor(
  tx: Transaction,
  actor: MemberRow,
  startedAs: string,
  now: Date,
): ImportContext | undefined {
  if (!can(actor, 'import-data')) return undefined;
  const { timeZone } = settingsForWeek(tx);
  return {
    memberId: actor.id,
    chapterName: nameKept(tx) ?? startedAs,
    timeZone,
    today: dateIn(now, timeZone),
  };
}

/**
 * Checks chapter-local readiness for each candidate email in a members import preview (AC1).
 * Never discloses whether an email belongs to an account in another chapter: only reports
 * chapter-local membership, chapter-local pending invitations, or addresses barred here.
 */
export function previewMembersImport(
  tx: Transaction,
  actor: MemberRow,
  people: MemberImportCandidate[],
  barred: InviteRefused['refused'],
): PreviewMembersImportResult | undefined {
  if (!can(actor, 'import-data') || !can(actor, 'invite')) return undefined;
  const here = new Set(
    tx
      .select({ userId: members.userId })
      .from(members)
      .where(ne(members.status, 'removed'))
      .all()
      .map(({ userId }) => userId),
  );
  const waiting = new Set(
    tx
      .select({ email: invitations.email })
      .from(invitations)
      .all()
      .map(({ email }) => email),
  );
  const barredByEmail = new Map(barred.map(({ email, reason }) => [email, reason]));

  const statuses = people.map(({ email, userId }) => {
    const barredReason = barredByEmail.get(email);
    if (barredReason) return { email, status: barredReason };
    if (userId !== undefined && here.has(userId)) return { email, status: 'member' as const };
    if (waiting.has(email)) return { email, status: 'invited' as const };
    return { email, status: 'ready' as const };
  });

  return { memberId: actor.id, statuses };
}

/**
 * Commits a confirmed batch of member invitations idempotently via `import_requests` (AC1).
 * Records a count-only audit entry (no emails or personal details).
 */
export function commitMembersImport(
  tx: Transaction,
  actor: MemberRow,
  requestId: string,
  fingerprint: string,
  people: MemberImportCandidate[],
  now: Date,
  barred: InviteRefused['refused'],
): CommitMembersImportResult | undefined {
  if (!can(actor, 'import-data') || !can(actor, 'invite')) return undefined;

  const prior = tx
    .select({ result: importRequests.result })
    .from(importRequests)
    .where(
      and(
        eq(importRequests.actorId, actor.id),
        eq(importRequests.kind, 'members'),
        eq(importRequests.requestId, requestId),
      ),
    )
    .get();
  if (prior?.result.kind === 'members') {
    if (prior.result.fingerprint !== fingerprint) return { refused: 'changed' };
    return {
      memberId: actor.id,
      invitedCount: prior.result.invitedCount,
      invited: [],
      auditId: null,
      replayed: true,
    };
  }

  const here = new Set(
    tx
      .select({ userId: members.userId })
      .from(members)
      .where(ne(members.status, 'removed'))
      .all()
      .map(({ userId }) => userId),
  );
  const waiting = new Set(
    tx
      .select({ email: invitations.email })
      .from(invitations)
      .all()
      .map(({ email }) => email),
  );
  const barredByEmail = new Map(barred.map(({ email, reason }) => [email, reason]));

  const refused: InviteRefused['refused'] = [];
  const seen = new Set<string>();
  for (const { email, userId } of people) {
    const barredReason = barredByEmail.get(email);
    if (barredReason) {
      refused.push({ email, reason: barredReason });
    } else if (userId !== undefined && here.has(userId)) {
      refused.push({ email, reason: 'member' });
    } else if (seen.has(email) || waiting.has(email)) {
      refused.push({ email, reason: 'invited' });
    }
    seen.add(email);
  }
  if (refused.length > 0) return { refused };

  const invited = people.map(({ email, role }) => ({
    id: crypto.randomUUID(),
    email,
    role,
    createdAt: now,
  }));
  // One row per statement to stay well below SQLite's bind parameter limit.
  for (const row of invited) tx.insert(invitations).values(row).run();

  const auditId = crypto.randomUUID();
  tx.insert(auditLog)
    .values({
      id: auditId,
      memberId: actor.id,
      kind: 'members-imported',
      detail: { importKind: 'members', count: invited.length },
      createdAt: now,
    })
    .run();

  const stored: ImportRequestResult = {
    kind: 'members',
    fingerprint,
    invitedCount: invited.length,
  };
  tx.insert(importRequests)
    .values({
      actorId: actor.id,
      kind: 'members',
      requestId,
      result: stored,
      createdAt: now,
    })
    .run();

  return {
    memberId: actor.id,
    invitedCount: invited.length,
    invited,
    auditId,
    replayed: false,
  };
}

/**
 * Rolls back a members import inside the chapter store if writing links to the directory fails.
 * Skips role re-checks so a concurrent demotion never leaves orphaned invitations behind.
 */
export function rollbackMembersImport(
  tx: Transaction,
  actorId: string,
  requestId: string,
  invitationIds: string[],
  auditId: string | null,
): void {
  if (invitationIds.length > 0) {
    for (const id of invitationIds) {
      tx.delete(invitations).where(eq(invitations.id, id)).run();
    }
  }
  if (auditId) {
    tx.delete(auditLog).where(eq(auditLog.id, auditId)).run();
  }
  tx.delete(importRequests)
    .where(
      and(
        eq(importRequests.actorId, actorId),
        eq(importRequests.kind, 'members'),
        eq(importRequests.requestId, requestId),
      ),
    )
    .run();
}

function pastEventWindow(
  date: string,
  timeZone: string,
  now: Date,
): { startsAt: Date; endsAt: Date } {
  const today = dateIn(now, timeZone);
  const startOfDay = firstInstantOfDate(date, timeZone);
  if (date < today) {
    const startsAt = momentOf(date, 12, timeZone);
    return { startsAt, endsAt: new Date(startsAt.getTime() + 60 * 60_000) };
  }
  const noon = momentOf(date, 12, timeZone);
  const noonEnd = new Date(noon.getTime() + 60 * 60_000);
  if (noonEnd <= now) return { startsAt: noon, endsAt: noonEnd };
  const startsAt = new Date(Math.max(startOfDay.getTime(), now.getTime() - 60 * 60_000));
  return { startsAt, endsAt: now };
}

/**
 * Imports past events with their dates and attendance idempotently via `import_requests` (AC2).
 * Refuses any date after today in the chapter's time zone and logs a count-only audit entry.
 */
export function importPastEvents(
  tx: Transaction,
  actor: MemberRow,
  asked: ImportPastEvents,
  fingerprint: string,
  now: Date,
): ImportPastEventsResult | ImportEventsRefused | undefined {
  if (!can(actor, 'import-data')) return undefined;

  const prior = tx
    .select({ result: importRequests.result })
    .from(importRequests)
    .where(
      and(
        eq(importRequests.actorId, actor.id),
        eq(importRequests.kind, 'events'),
        eq(importRequests.requestId, asked.requestId),
      ),
    )
    .get();
  if (prior?.result.kind === 'events') {
    if (prior.result.fingerprint !== fingerprint) return { refused: 'changed' };
    return {
      memberId: actor.id,
      importedCount: prior.result.importedCount,
      events: prior.result.events,
    };
  }

  const { timeZone } = settingsForWeek(tx);
  const today = dateIn(now, timeZone);
  if (asked.events.some((event) => event.date > today)) {
    return { refused: 'futureDate' };
  }

  const created: ImportPastEventsResult['events'] = [];
  for (const row of asked.events) {
    const id = crypto.randomUUID();
    const { startsAt, endsAt } = pastEventWindow(row.date, timeZone, now);
    const signups = row.signups ?? null;
    tx.insert(events)
      .values({
        id,
        ownerId: actor.id,
        title: row.title,
        description: row.description,
        location: row.location,
        audience: '',
        startsAt,
        endsAt,
        publishedAt: endsAt,
        capacity: Math.max(row.attendance, signups ?? 0),
        importedAttendance: row.attendance,
        importedSignups: signups,
      })
      .run();
    created.push({
      id,
      title: row.title,
      date: row.date,
      attendance: row.attendance,
      signups,
    });
  }

  tx.insert(auditLog)
    .values({
      id: crypto.randomUUID(),
      memberId: actor.id,
      kind: 'events-imported',
      detail: { importKind: 'events', count: created.length },
      createdAt: now,
    })
    .run();

  const stored: ImportRequestResult = {
    kind: 'events',
    fingerprint,
    importedCount: created.length,
    events: created,
  };
  tx.insert(importRequests)
    .values({
      actorId: actor.id,
      kind: 'events',
      requestId: asked.requestId,
      result: stored,
      createdAt: now,
    })
    .run();

  return {
    memberId: actor.id,
    importedCount: created.length,
    events: created,
  };
}
