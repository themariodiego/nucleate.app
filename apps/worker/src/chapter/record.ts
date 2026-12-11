import { can, type Role } from '@nucleate/shared';
import type {
  OwnRecord,
  RecordEntry,
  RecordEntryChange,
  RecordKind,
  SharedRecord,
} from '@nucleate/shared/record';
import { and, asc, desc, eq, isNotNull, ne } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive, shownMembers } from './members';
import {
  eventRoles,
  events,
  memberRoleHistory,
  members,
  playbooks,
  playbookVersions,
  recordEntries,
  recordShares,
  taskEvents,
  tasks,
  teamMembers,
  teams,
} from './schema';
import { nameKept, settingsForWeek } from './settings';

// A member's own contribution record (story 9.1): finished tasks with dates, events crewed,
// roles held and playbooks written. Private by default: only the member themselves sees it,
// unless they explicitly share it with an active lead of the chapter (`can(..., 'view-record')`).

type Member = typeof members.$inferSelect;

const roleLabel: Record<Role, string> = {
  lead: 'Lead',
  coordinator: 'Coordinator',
  member: 'Member',
};

interface RawEntry {
  key: string;
  kind: RecordKind;
  original: string;
  at: Date;
}

/** Finished tasks held by this member, dated by their latest approval moment. */
function taskEntries(tx: Transaction, memberId: string): RawEntry[] {
  const done = tx
    .select({
      id: tasks.id,
      title: tasks.title,
      updatedAt: tasks.updatedAt,
      createdAt: tasks.createdAt,
    })
    .from(tasks)
    .where(and(eq(tasks.holderId, memberId), eq(tasks.state, 'done')))
    .all();
  if (done.length === 0) return [];
  const approvals = tx
    .select({ taskId: taskEvents.taskId, at: taskEvents.createdAt })
    .from(taskEvents)
    .where(eq(taskEvents.kind, 'approved'))
    .orderBy(desc(taskEvents.createdAt))
    .all();
  const approvedAt = new Map<string, Date>();
  for (const row of approvals) {
    if (!approvedAt.has(row.taskId)) approvedAt.set(row.taskId, row.at);
  }
  return done.map((task) => ({
    key: `task:${task.id}`,
    kind: 'task',
    original: task.title,
    at: approvedAt.get(task.id) ?? task.updatedAt ?? task.createdAt,
  }));
}

/** Published events where this member held one or more crew roles. */
function eventEntries(tx: Transaction, memberId: string): RawEntry[] {
  const held = tx
    .select({
      eventId: events.id,
      title: events.title,
      startsAt: events.startsAt,
      roleName: eventRoles.name,
    })
    .from(eventRoles)
    .innerJoin(events, and(eq(events.id, eventRoles.eventId), isNotNull(events.publishedAt)))
    .where(eq(eventRoles.holderId, memberId))
    .orderBy(asc(eventRoles.name))
    .all();
  const grouped = new Map<string, { title: string; startsAt: Date; roles: string[] }>();
  for (const row of held) {
    const existing = grouped.get(row.eventId);
    if (existing) {
      if (!existing.roles.includes(row.roleName)) existing.roles.push(row.roleName);
    } else {
      grouped.set(row.eventId, {
        title: row.title,
        startsAt: row.startsAt,
        roles: [row.roleName],
      });
    }
  }
  return [...grouped.entries()].map(([eventId, info]) => ({
    key: `event:${eventId}`,
    kind: 'event',
    original: `${info.title} — ${info.roles.join(', ')}`,
    at: info.startsAt,
  }));
}

/** Current and past chapter roles plus team coordinator and team member roles. */
function roleEntries(tx: Transaction, member: Member, chapterName: string): RawEntry[] {
  const result: RawEntry[] = [];
  const past = tx
    .select({
      role: memberRoleHistory.role,
      startedAt: memberRoleHistory.startedAt,
      endedAt: memberRoleHistory.endedAt,
    })
    .from(memberRoleHistory)
    .where(eq(memberRoleHistory.memberId, member.id))
    .orderBy(desc(memberRoleHistory.endedAt))
    .all();

  const currentRoleSince = past[0]?.endedAt ?? member.createdAt;
  result.push({
    key: `role:chapter:${member.role}`,
    kind: 'role',
    original: `${roleLabel[member.role]}, ${chapterName}`,
    at: currentRoleSince,
  });

  const seenRoles = new Set<Role>([member.role]);
  for (const row of past) {
    if (seenRoles.has(row.role)) continue;
    seenRoles.add(row.role);
    result.push({
      key: `role:chapter:${row.role}`,
      kind: 'role',
      original: `${roleLabel[row.role]}, ${chapterName}`,
      at: row.startedAt,
    });
  }

  const memberTeams = tx
    .select({
      teamId: teams.id,
      name: teams.name,
      coordinatorId: teams.coordinatorId,
      joinedAt: teamMembers.createdAt,
      teamUpdatedAt: teams.updatedAt,
    })
    .from(teamMembers)
    .innerJoin(teams, eq(teams.id, teamMembers.teamId))
    .where(eq(teamMembers.memberId, member.id))
    .all();

  for (const team of memberTeams) {
    if (team.coordinatorId === member.id) {
      result.push({
        key: `role:team-coordinator:${team.teamId}`,
        kind: 'role',
        original: `Team coordinator, ${team.name}`,
        at: team.teamUpdatedAt ?? team.joinedAt,
      });
    } else {
      result.push({
        key: `role:team:${team.teamId}`,
        kind: 'role',
        original: `${team.name} team`,
        at: team.joinedAt,
      });
    }
  }
  return result;
}

/** Playbooks whose first version was published by this member (or seeded under their ownership). */
function playbookEntries(tx: Transaction, memberId: string): RawEntry[] {
  const allGuides = tx.select().from(playbooks).all();
  if (allGuides.length === 0) return [];
  const firstVersions = tx
    .select({
      guideId: playbookVersions.guideId,
      publication: playbookVersions.publication,
    })
    .from(playbookVersions)
    .where(eq(playbookVersions.version, 1))
    .all();
  const v1ByGuide = new Map(firstVersions.map((row) => [row.guideId, row.publication]));

  const written: RawEntry[] = [];
  for (const guide of allGuides) {
    const v1Pub = guide.version === 1 ? guide.publication : (v1ByGuide.get(guide.id) ?? null);
    const authored = v1Pub ? v1Pub.by === memberId : guide.ownerId === memberId;
    if (!authored) continue;
    written.push({
      key: `playbook:${guide.id}`,
      kind: 'playbook',
      original: guide.title,
      at: v1Pub ? new Date(v1Pub.at) : guide.createdAt,
    });
  }
  return written;
}

/** Builds a member's complete record with their custom wording and hidden choices applied. */
function entriesFor(tx: Transaction, member: Member, chapterName: string): RecordEntry[] {
  const raw: RawEntry[] = [
    ...taskEntries(tx, member.id),
    ...eventEntries(tx, member.id),
    ...roleEntries(tx, member, chapterName),
    ...playbookEntries(tx, member.id),
  ];
  const overrides = new Map(
    tx
      .select()
      .from(recordEntries)
      .where(eq(recordEntries.memberId, member.id))
      .all()
      .map((row) => [row.entryKey, row]),
  );
  return raw
    .sort((a, b) => b.at.getTime() - a.at.getTime() || a.key.localeCompare(b.key))
    .map((item) => {
      const saved = overrides.get(item.key);
      const custom = saved?.customText ?? null;
      return {
        key: item.key,
        kind: item.kind,
        original: item.original,
        custom,
        text: custom ?? item.original,
        hidden: saved?.hidden ?? false,
        at: item.at.toISOString(),
      };
    });
}

/** Resolves the chapter's latest display name and the reader's time zone. */
function chapterDetails(tx: Transaction, fallbackName: string, viewer: Member) {
  const chapterName = nameKept(tx) ?? fallbackName;
  const timeZone = viewer.timeZone ?? settingsForWeek(tx).timeZone;
  return { chapterName, timeZone };
}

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
