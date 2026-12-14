import { asc, eq } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { iso, maybeIso, type MemberChapterExport } from './privacy-data-helpers';
import {
  comments,
  eventAttendance,
  eventRoles,
  events,
  feedFeedback,
  fileLinks,
  joinRequests,
  onboardingProgress,
  onboardingSteps,
  playbooks,
  playbookSuggestions,
  playbookVersions,
  proposalComments,
  proposals,
  publications,
  signups,
  submissions,
  tasks,
  teamMembers,
} from './schema';

export type MemberWorkExport = Pick<
  MemberChapterExport,
  | 'teams'
  | 'joinRequests'
  | 'onboardingProgress'
  | 'tasks'
  | 'comments'
  | 'submissions'
  | 'publications'
  | 'feedActivity'
  | 'events'
  | 'proposals'
  | 'proposalComments'
  | 'playbooks'
  | 'playbookSuggestions'
  | 'fileLinksAdded'
>;

function collectMemberTasks(
  tx: Transaction,
  id: string,
  teamNames: Map<string, string>,
): Pick<MemberWorkExport, 'tasks' | 'comments' | 'submissions'> {
  const mySubmissions = tx
    .select()
    .from(submissions)
    .where(eq(submissions.memberId, id))
    .orderBy(asc(submissions.createdAt))
    .all();
  const submittedTaskIds = new Set(mySubmissions.map((row) => row.taskId));
  const myComments = tx
    .select()
    .from(comments)
    .where(eq(comments.memberId, id))
    .orderBy(asc(comments.createdAt))
    .all();
  const allTasks = tx.select().from(tasks).orderBy(asc(tasks.createdAt)).all();
  const taskTitles = new Map(allTasks.map((row) => [row.id, row.title]));

  const myTasks = allTasks.flatMap((row) => {
    const involved: string[] = [];
    if (row.suggestedBy === id) involved.push('suggested');
    if (row.publishedBy === id) involved.push('published');
    if (row.holderId === id) involved.push('holder');
    if (row.decidedBy === id) involved.push('decided');
    if (submittedTaskIds.has(row.id)) involved.push('submitted');
    if (involved.length === 0) return [];
    return [
      {
        id: row.id,
        title: row.title,
        why: row.why,
        done: row.done,
        size: row.size,
        state: row.state,
        due: row.due,
        team: row.teamId ? (teamNames.get(row.teamId) ?? null) : null,
        roles: involved,
        createdAt: iso(row.createdAt),
        publishedAt: maybeIso(row.publishedAt),
      },
    ];
  });

  return {
    tasks: myTasks,
    comments: myComments.map((row) => ({
      id: row.id,
      taskId: row.taskId,
      taskTitle: taskTitles.get(row.taskId) ?? '',
      body: row.body,
      viaClaude: row.viaClaude,
      createdAt: iso(row.createdAt),
      editedAt: maybeIso(row.editedAt),
    })),
    submissions: mySubmissions.map((row) => ({
      id: row.id,
      taskId: row.taskId,
      taskTitle: taskTitles.get(row.taskId) ?? '',
      note: row.note,
      links: row.links,
      viaClaude: row.viaClaude,
      createdAt: iso(row.createdAt),
    })),
  };
}

function collectMemberEvents(tx: Transaction, id: string): MemberWorkExport['events'] {
  const allEvents = tx.select().from(events).orderBy(asc(events.startsAt)).all();
  const eventTitles = new Map(allEvents.map((row) => [row.id, row.title]));
  return {
    owned: allEvents
      .filter((row) => row.ownerId === id)
      .map((row) => ({
        id: row.id,
        title: row.title,
        startsAt: iso(row.startsAt),
        endsAt: iso(row.endsAt),
        publishedAt: maybeIso(row.publishedAt),
      })),
    signups: tx
      .select()
      .from(signups)
      .where(eq(signups.memberId, id))
      .orderBy(asc(signups.createdAt))
      .all()
      .map((row) => ({
        eventId: row.eventId,
        eventTitle: eventTitles.get(row.eventId) ?? '',
        status: row.status,
        deviceZone: row.deviceZone,
        createdAt: iso(row.createdAt),
      })),
    attended: tx
      .select()
      .from(eventAttendance)
      .where(eq(eventAttendance.memberId, id))
      .all()
      .map((row) => ({
        eventId: row.eventId,
        eventTitle: eventTitles.get(row.eventId) ?? '',
      })),
    crewRoles: tx
      .select()
      .from(eventRoles)
      .where(eq(eventRoles.holderId, id))
      .all()
      .map((row) => ({
        eventId: row.eventId,
        eventTitle: eventTitles.get(row.eventId) ?? '',
        roleName: row.name,
      })),
  };
}

function collectMemberPlaybooks(
  tx: Transaction,
  id: string,
): Pick<MemberWorkExport, 'playbooks' | 'playbookSuggestions'> {
  const allGuides = tx.select().from(playbooks).orderBy(asc(playbooks.createdAt)).all();
  const guideTitles = new Map(allGuides.map((row) => [row.id, row.title]));
  const authoredVersionsByGuide = new Map<string, number[]>();
  for (const row of tx.select().from(playbookVersions).all()) {
    if (row.publication?.by === id) {
      const list = authoredVersionsByGuide.get(row.guideId) ?? [];
      list.push(row.version);
      authoredVersionsByGuide.set(row.guideId, list);
    }
  }
  const myPlaybooks = allGuides.flatMap((row) => {
    const versions = [...(authoredVersionsByGuide.get(row.id) ?? [])];
    if (row.publication?.by === id) versions.push(row.version);
    versions.sort((a, b) => a - b);
    const isOwner = row.ownerId === id;
    if (!isOwner && versions.length === 0) return [];
    return [
      {
        id: row.id,
        title: row.title,
        category: row.category,
        purpose: row.purpose,
        owner: isOwner,
        authoredVersions: versions,
        createdAt: iso(row.createdAt),
      },
    ];
  });

  // Suggestions are fanned out per recipient; deduplicate by suggestion id.
  const suggestionMap = new Map<string, MemberWorkExport['playbookSuggestions'][number]>();
  for (const row of tx
    .select()
    .from(playbookSuggestions)
    .where(eq(playbookSuggestions.byId, id))
    .orderBy(asc(playbookSuggestions.createdAt))
    .all()) {
    if (!suggestionMap.has(row.id)) {
      suggestionMap.set(row.id, {
        id: row.id,
        guideId: row.guideId,
        guideTitle: guideTitles.get(row.guideId) ?? '',
        body: row.body,
        createdAt: iso(row.createdAt),
      });
    }
  }
  return { playbooks: myPlaybooks, playbookSuggestions: [...suggestionMap.values()] };
}

/** Collects one member's shared-work records (teams, tasks, events, proposals, playbooks, file links). */
export function exportMemberWork(
  tx: Transaction,
  id: string,
  teamNames: Map<string, string>,
  coordinatedTeams: Set<string>,
): MemberWorkExport {
  const stepTitles = new Map(
    tx
      .select({ id: onboardingSteps.id, title: onboardingSteps.title })
      .from(onboardingSteps)
      .all()
      .map((row) => [row.id, row.title]),
  );
  const allProposals = tx.select().from(proposals).orderBy(asc(proposals.createdAt)).all();
  const proposalTitles = new Map(allProposals.map((row) => [row.id, row.title]));

  return {
    teams: tx
      .select()
      .from(teamMembers)
      .where(eq(teamMembers.memberId, id))
      .orderBy(asc(teamMembers.createdAt))
      .all()
      .map((row) => ({
        id: row.teamId,
        name: teamNames.get(row.teamId) ?? '',
        coordinator: coordinatedTeams.has(row.teamId),
        joinedAt: iso(row.createdAt),
      })),
    joinRequests: tx
      .select()
      .from(joinRequests)
      .where(eq(joinRequests.memberId, id))
      .orderBy(asc(joinRequests.createdAt))
      .all()
      .map((row) => ({
        teamId: row.teamId,
        teamName: teamNames.get(row.teamId) ?? '',
        status: row.status,
        createdAt: iso(row.createdAt),
        updatedAt: maybeIso(row.updatedAt),
      })),
    onboardingProgress: tx
      .select()
      .from(onboardingProgress)
      .where(eq(onboardingProgress.memberId, id))
      .orderBy(asc(onboardingProgress.createdAt))
      .all()
      .map((row) => ({
        stepId: row.stepId,
        stepTitle: stepTitles.get(row.stepId) ?? '',
        completedAt: iso(row.createdAt),
      })),
    ...collectMemberTasks(tx, id, teamNames),
    publications: tx
      .select()
      .from(publications)
      .where(eq(publications.memberId, id))
      .all()
      .map((row) => ({
        id: row.id,
        kind: row.kind,
        title: row.title,
        body: row.body,
        publishedAt: maybeIso(row.publishedAt),
      })),
    feedActivity: tx
      .select()
      .from(feedFeedback)
      .where(eq(feedFeedback.memberId, id))
      .orderBy(asc(feedFeedback.createdAt))
      .all()
      .map((row) => ({
        itemId: row.itemId,
        kind: row.key === 'cheer' ? ('cheer' as const) : ('comment' as const),
        body: row.body,
        createdAt: iso(row.createdAt),
      })),
    events: collectMemberEvents(tx, id),
    proposals: allProposals
      .filter((row) => row.proposerId === id)
      .map((row) => ({
        id: row.id,
        title: row.title,
        goal: row.goal,
        audience: row.audience,
        needs: row.needs,
        roughDate: row.roughDate,
        budgetMinor: row.budgetMinor,
        currency: row.currency,
        status: row.status,
        createdAt: iso(row.createdAt),
      })),
    proposalComments: tx
      .select()
      .from(proposalComments)
      .where(eq(proposalComments.authorId, id))
      .orderBy(asc(proposalComments.createdAt))
      .all()
      .map((row) => ({
        id: row.id,
        proposalId: row.proposalId,
        proposalTitle: proposalTitles.get(row.proposalId) ?? '',
        body: row.body,
        createdAt: iso(row.createdAt),
      })),
    ...collectMemberPlaybooks(tx, id),
    fileLinksAdded: tx
      .select()
      .from(fileLinks)
      .where(eq(fileLinks.addedByMemberId, id))
      .orderBy(asc(fileLinks.createdAt))
      .all()
      .map((row) => ({
        id: row.id,
        targetKind: row.targetKind,
        targetId: row.targetId,
        url: row.url,
        title: row.title,
        createdAt: iso(row.createdAt),
      })),
  };
}
