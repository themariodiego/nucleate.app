import { can } from '@nucleate/shared';
import { formerMemberName, type ChapterContentExport } from '@nucleate/shared/privacy-data';
import { asc } from 'drizzle-orm';
import {
  groupPlaybookVersions,
  groupTaskActivity,
  loadChapterHistory,
  loadPublishedEvents,
  loadPublishedFeed,
  type NameLookup,
} from './chapter-export-helpers';
import type { Transaction } from './chapter-store';
import { iso, maybeIso, type ChapterMeta, type MemberRow } from './privacy-data-helpers';
import {
  fileLinks,
  members,
  onboardingSteps,
  opportunities,
  perks,
  playbooks,
  seasons,
  tasks,
  teamMembers,
  teams,
  templates,
} from './schema';
import { settingsOf } from './settings';

/**
 * Exports shared chapter content for an active chapter lead (story 12.4, AC3).
 * Strictly excludes all private data: focus sessions, private goals, 1:1s, growth records,
 * member emails, pending invitation emails, Slack webhooks, feedback, unpublished event drafts,
 * and partner personal contact PII.
 */
export function exportChapterContent(
  tx: Transaction,
  actor: MemberRow,
  chapter: ChapterMeta,
  now: Date,
): ChapterContentExport | undefined {
  if (!can(actor, 'export-chapter')) return undefined;

  const allMembers = tx
    .select({
      id: members.id,
      name: members.name,
      role: members.role,
      status: members.status,
      createdAt: members.createdAt,
    })
    .from(members)
    .orderBy(asc(members.createdAt))
    .all();
  const memberNames = new Map(allMembers.map((row) => [row.id, row.name || formerMemberName]));
  const nameOf: NameLookup = (memberId) =>
    memberId ? (memberNames.get(memberId) ?? formerMemberName) : null;

  const teamRows = tx.select().from(teams).orderBy(asc(teams.nameKey)).all();
  const teamNames = new Map(teamRows.map((row) => [row.id, row.name]));
  const membershipsByTeam = new Map<string, string[]>();
  for (const row of tx.select().from(teamMembers).orderBy(asc(teamMembers.createdAt)).all()) {
    const list = membershipsByTeam.get(row.teamId) ?? [];
    list.push(memberNames.get(row.memberId) ?? formerMemberName);
    membershipsByTeam.set(row.teamId, list);
  }

  const guideRows = tx.select().from(playbooks).orderBy(asc(playbooks.createdAt)).all();
  const guideTitles = new Map(guideRows.map((row) => [row.id, row.title]));
  const versionsByGuide = groupPlaybookVersions(tx, nameOf);
  const { commentsByTask, submissionsByTask } = groupTaskActivity(tx, memberNames);
  const { exportedEvents, publishedEventIds } = loadPublishedEvents(tx, memberNames, nameOf);
  const currentSettings = settingsOf(tx, chapter.name);

  return {
    version: 1,
    exportedAt: iso(now),
    chapter: {
      id: chapter.id,
      slug: chapter.slug,
      name: currentSettings.name,
      settings: {
        name: currentSettings.name,
        timeZone: currentSettings.timeZone,
        weekStart: currentSettings.weekStart,
        currency: currentSettings.currency,
        budgetLimitMinor: currentSettings.budgetLimitMinor,
        accent: currentSettings.accent,
        leaderboard: currentSettings.leaderboard,
        xpSmall: currentSettings.xpSmall,
        xpMedium: currentSettings.xpMedium,
        xpLarge: currentSettings.xpLarge,
      },
    },
    teams: teamRows.map((row) => ({
      id: row.id,
      name: row.name,
      purpose: row.purpose,
      coordinatorName: nameOf(row.coordinatorId),
      memberNames: membershipsByTeam.get(row.id) ?? [],
      createdAt: iso(row.createdAt),
    })),
    members: allMembers
      .filter((row) => Boolean(row.name))
      .map((row) => ({
        id: row.id,
        name: row.name,
        role: row.role,
        status: row.status,
        joinedAt: iso(row.createdAt),
      })),
    onboardingSteps: tx
      .select()
      .from(onboardingSteps)
      .orderBy(asc(onboardingSteps.position))
      .all()
      .map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title,
        enabled: row.enabled,
        position: row.position,
        playbookId: row.playbookId,
      })),
    tasks: tx
      .select()
      .from(tasks)
      .orderBy(asc(tasks.createdAt))
      .all()
      .map((row) => ({
        id: row.id,
        title: row.title,
        why: row.why,
        done: row.done,
        size: row.size,
        state: row.state,
        due: row.due,
        example: row.example,
        team: row.teamId ? (teamNames.get(row.teamId) ?? null) : null,
        playbook: row.playbookId ? (guideTitles.get(row.playbookId) ?? null) : null,
        holder: nameOf(row.holderId),
        suggestedBy: nameOf(row.suggestedBy),
        publishedBy: nameOf(row.publishedBy),
        createdAt: iso(row.createdAt),
        publishedAt: maybeIso(row.publishedAt),
        comments: commentsByTask.get(row.id) ?? [],
        submissions: submissionsByTask.get(row.id) ?? [],
      })),
    templates: tx
      .select()
      .from(templates)
      .orderBy(asc(templates.createdAt))
      .all()
      .map((row) => ({
        id: row.id,
        title: row.title,
        why: row.why,
        done: row.done,
        size: row.size,
        team: row.teamId ? (teamNames.get(row.teamId) ?? null) : null,
        playbook: row.playbookId ? (guideTitles.get(row.playbookId) ?? null) : null,
        createdBy: nameOf(row.createdBy),
        createdAt: iso(row.createdAt),
      })),
    playbooks: guideRows.map((row) => ({
      id: row.id,
      title: row.title,
      category: row.category,
      purpose: row.purpose,
      body: row.body,
      owner: nameOf(row.ownerId),
      version: row.version,
      reviewedAt: maybeIso(row.reviewedAt),
      createdAt: iso(row.createdAt),
      versions: versionsByGuide.get(row.id) ?? [],
    })),
    events: exportedEvents,
    feed: loadPublishedFeed(tx, memberNames, now),
    fileLinks: tx
      .select()
      .from(fileLinks)
      .orderBy(asc(fileLinks.createdAt))
      .all()
      .filter((row) => row.targetKind !== 'event' || publishedEventIds.has(row.targetId))
      .map((row) => ({
        id: row.id,
        targetKind: row.targetKind,
        targetId: row.targetId,
        url: row.url,
        title: row.title,
        addedBy: nameOf(row.addedByMemberId),
        createdAt: iso(row.createdAt),
      })),
    opportunities: tx
      .select()
      .from(opportunities)
      .orderBy(asc(opportunities.createdAt))
      .all()
      .map((row) => ({
        id: row.id,
        title: row.title,
        kind: row.kind,
        link: row.link,
        closingDate: row.closingDate,
        postedBy: memberNames.get(row.postedById) ?? formerMemberName,
        createdAt: iso(row.createdAt),
      })),
    perks: tx
      .select()
      .from(perks)
      .orderBy(asc(perks.createdAt))
      .all()
      .map((row) => ({
        id: row.id,
        name: row.name,
        what: row.what,
        role: row.role,
        xp: row.xp,
        createdBy: memberNames.get(row.byId) ?? formerMemberName,
        createdAt: iso(row.createdAt),
      })),
    seasons: tx
      .select()
      .from(seasons)
      .orderBy(asc(seasons.startsAt))
      .all()
      .map((row) => ({
        id: row.id,
        name: row.name,
        firstDay: row.firstDay,
        lastDay: row.lastDay,
        startsAt: iso(row.startsAt),
        endsAt: iso(row.endsAt),
        createdAt: iso(row.createdAt),
      })),
    history: loadChapterHistory(tx),
  };
}
