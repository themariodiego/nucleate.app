import type { Role } from '@nucleate/shared';
import type { RecordEntry, RecordKind } from '@nucleate/shared/record';
import { and, asc, desc, eq, inArray, isNotNull } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import {
  eventRoles,
  events,
  memberRoleHistory,
  members,
  playbooks,
  playbookVersions,
  recordEntries,
  taskEvents,
  tasks,
  teamMembers,
  teams,
} from './schema';
import { nameKept, settingsForWeek } from './settings';

// Entry collection for a member's contribution record (story 9.1): finished tasks with approval
// dates, published events crewed, current and past chapter/team roles, and playbooks authored.

export type RecordMember = typeof members.$inferSelect;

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
    .where(
      and(
        eq(taskEvents.kind, 'approved'),
        inArray(
          taskEvents.taskId,
          done.map((task) => task.id),
        ),
      ),
    )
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
function roleEntries(tx: Transaction, member: RecordMember, chapterName: string): RawEntry[] {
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
export function entriesFor(
  tx: Transaction,
  member: RecordMember,
  chapterName: string,
): RecordEntry[] {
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
export function chapterDetails(tx: Transaction, fallbackName: string, viewer: RecordMember) {
  const chapterName = nameKept(tx) ?? fallbackName;
  const timeZone = viewer.timeZone ?? settingsForWeek(tx).timeZone;
  return { chapterName, timeZone };
}
