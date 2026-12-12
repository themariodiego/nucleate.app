import { can, leavesNoLead } from '@nucleate/shared';
import {
  formerMemberName,
  type ChapterContentExport,
  type MemberDataExport,
} from '@nucleate/shared/privacy-data';
import { and, asc, eq, inArray, isNotNull, or } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { releaseFutureRoles } from './crew';
import { leaveFutureEvents } from './events';
import { clearFileLinkAuthor } from './file-links';
import { clearMemberGoals } from './goals';
import { removeOneOnOnesOfMember } from './one-on-ones';
import { unassignPartnersOfMember } from './partners';
import {
  auditLog,
  comments,
  digestSchedule,
  eventAttendance,
  eventReminders,
  eventRoles,
  events,
  eventWraps,
  feedback,
  feedbackNotifications,
  feedFeedback,
  fileLinks,
  focusSessions,
  goals,
  goalTasks,
  importRequests,
  invitations,
  joinRequests,
  mailOff,
  mailPreferenceRevisions,
  mailQueue,
  memberRoleHistory,
  members,
  notifications,
  onboardingProgress,
  onboardingSteps,
  oneOnOneActionItems,
  oneOnOnes,
  opportunities,
  opportunitySaves,
  perkRequests,
  perks,
  photos,
  playbooks,
  playbookSuggestions,
  playbookVersions,
  proposalComments,
  proposals,
  publications,
  rankChoices,
  recordEntries,
  recordShares,
  seasons,
  signups,
  submissions,
  tasks,
  teamMembers,
  teams,
  templates,
  weeklyGoals,
  xpLedger,
} from './schema';
import { settingsWithHistory } from './settings';
import { relisting } from './working';

type MemberRow = typeof members.$inferSelect;
export interface ChapterMeta {
  id: string;
  slug: string;
  name: string;
}

/** Chapter-side payload for a member's own personal data export (combined with directory & connector info in the API route). */
export type MemberChapterExport = Omit<MemberDataExport, 'account' | 'connector'>;

const iso = (date: Date) => date.toISOString();
const maybeIso = (date: Date | null) => (date ? date.toISOString() : null);

/**
 * Collects everything the chapter store holds about one member (story 12.4, AC1).
 * Strictly scoped to `member.id` — never reads another member's private data, partner contacts, or Slack webhooks.
 */
export function exportMemberChapterData(
  tx: Transaction,
  member: MemberRow,
  chapter: ChapterMeta,
  now: Date,
): MemberChapterExport {
  const id = member.id;
  const memberNames = new Map(
    tx
      .select({ id: members.id, name: members.name })
      .from(members)
      .all()
      .map((row) => [row.id, row.name || formerMemberName]),
  );
  const nameOf = (memberId: string | null) =>
    memberId ? (memberNames.get(memberId) ?? formerMemberName) : null;

  const teamRows = tx.select().from(teams).all();
  const teamNames = new Map(teamRows.map((row) => [row.id, row.name]));
  const coordinatedTeams = new Set(
    teamRows.filter((row) => row.coordinatorId === id).map((row) => row.id),
  );

  const photoRow = tx
    .select({ id: photos.id, createdAt: photos.createdAt })
    .from(photos)
    .where(eq(photos.memberId, id))
    .get();

  const myTeams = tx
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
    }));

  const myJoinRequests = tx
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
    }));

  const stepTitles = new Map(
    tx
      .select({ id: onboardingSteps.id, title: onboardingSteps.title })
      .from(onboardingSteps)
      .all()
      .map((row) => [row.id, row.title]),
  );
  const myOnboarding = tx
    .select()
    .from(onboardingProgress)
    .where(eq(onboardingProgress.memberId, id))
    .orderBy(asc(onboardingProgress.createdAt))
    .all()
    .map((row) => ({
      stepId: row.stepId,
      stepTitle: stepTitles.get(row.stepId) ?? '',
      completedAt: iso(row.createdAt),
    }));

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

  const myPublications = tx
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
    }));

  const myFeedActivity: MemberChapterExport['feedActivity'] = tx
    .select()
    .from(feedFeedback)
    .where(eq(feedFeedback.memberId, id))
    .orderBy(asc(feedFeedback.createdAt))
    .all()
    .map((row) => ({
      itemId: row.itemId,
      kind: row.key === 'cheer' ? 'cheer' : 'comment',
      body: row.body,
      createdAt: iso(row.createdAt),
    }));

  const allEvents = tx.select().from(events).orderBy(asc(events.startsAt)).all();
  const eventTitles = new Map(allEvents.map((row) => [row.id, row.title]));
  const myOwnedEvents = allEvents
    .filter((row) => row.ownerId === id)
    .map((row) => ({
      id: row.id,
      title: row.title,
      startsAt: iso(row.startsAt),
      endsAt: iso(row.endsAt),
      publishedAt: maybeIso(row.publishedAt),
    }));
  const mySignups = tx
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
    }));
  const myAttendance = tx
    .select()
    .from(eventAttendance)
    .where(eq(eventAttendance.memberId, id))
    .all()
    .map((row) => ({
      eventId: row.eventId,
      eventTitle: eventTitles.get(row.eventId) ?? '',
    }));
  const myCrewRoles = tx
    .select()
    .from(eventRoles)
    .where(eq(eventRoles.holderId, id))
    .all()
    .map((row) => ({
      eventId: row.eventId,
      eventTitle: eventTitles.get(row.eventId) ?? '',
      roleName: row.name,
    }));

  const allProposals = tx.select().from(proposals).orderBy(asc(proposals.createdAt)).all();
  const proposalTitles = new Map(allProposals.map((row) => [row.id, row.title]));
  const myProposals = allProposals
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
    }));
  const myProposalComments = tx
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
    }));

  const allGuides = tx.select().from(playbooks).orderBy(asc(playbooks.createdAt)).all();
  const guideTitles = new Map(allGuides.map((row) => [row.id, row.title]));
  const allGuideVersions = tx.select().from(playbookVersions).all();
  const authoredVersionsByGuide = new Map<string, number[]>();
  for (const row of allGuideVersions) {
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
  const suggestionMap = new Map<
    string,
    { id: string; guideId: string; guideTitle: string; body: string; createdAt: string }
  >();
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

  const myFileLinks = tx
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
    }));

  const myFocusSessions = tx
    .select()
    .from(focusSessions)
    .where(eq(focusSessions.memberId, id))
    .orderBy(asc(focusSessions.startedAt))
    .all()
    .map((row) => ({
      id: row.id,
      label: row.label,
      taskId: row.taskId,
      minutes: row.minutes,
      startedAt: iso(row.startedAt),
      endedAt: maybeIso(row.endedAt),
      workedSeconds: row.workedSeconds,
      done: row.done,
      shared: row.shared,
    }));

  const myWeeklyGoal =
    tx
      .select({ hours: weeklyGoals.hours })
      .from(weeklyGoals)
      .where(eq(weeklyGoals.memberId, id))
      .get()?.hours ?? null;

  const myXpRows = tx
    .select()
    .from(xpLedger)
    .where(eq(xpLedger.memberId, id))
    .orderBy(asc(xpLedger.createdAt))
    .all();
  const totalXp = myXpRows.reduce((sum, row) => sum + row.amount, 0);

  const myRankChoice =
    tx
      .select({ takingPart: rankChoices.takingPart })
      .from(rankChoices)
      .where(eq(rankChoices.memberId, id))
      .get()?.takingPart ?? null;

  const perkNames = new Map(
    tx
      .select({ id: perks.id, name: perks.name })
      .from(perks)
      .all()
      .map((row) => [row.id, row.name]),
  );
  const myPerkRequests = tx
    .select()
    .from(perkRequests)
    .where(eq(perkRequests.memberId, id))
    .orderBy(asc(perkRequests.createdAt))
    .all()
    .map((row) => ({
      id: row.id,
      perkId: row.perkId,
      perkName: perkNames.get(row.perkId) ?? '',
      requestedAt: iso(row.createdAt),
      confirmedAt: maybeIso(row.confirmedAt),
      confirmedBy: nameOf(row.confirmedById),
    }));

  const myRecordEntries = tx
    .select()
    .from(recordEntries)
    .where(eq(recordEntries.memberId, id))
    .orderBy(asc(recordEntries.entryKey))
    .all()
    .map((row) => ({
      entryKey: row.entryKey,
      customText: row.customText,
      hidden: row.hidden,
      updatedAt: iso(row.updatedAt),
    }));
  const myRecordShares = tx
    .select()
    .from(recordShares)
    .where(eq(recordShares.memberId, id))
    .orderBy(asc(recordShares.createdAt))
    .all()
    .map((row) => ({
      leadName: nameOf(row.leadId) ?? formerMemberName,
      sharedAt: iso(row.createdAt),
    }));
  const myRoleHistory = tx
    .select()
    .from(memberRoleHistory)
    .where(eq(memberRoleHistory.memberId, id))
    .orderBy(asc(memberRoleHistory.startedAt))
    .all()
    .map((row) => ({
      role: row.role,
      startedAt: iso(row.startedAt),
      endedAt: iso(row.endedAt),
    }));

  const seasonNames = new Map(
    tx
      .select({ id: seasons.id, name: seasons.name })
      .from(seasons)
      .all()
      .map((row) => [row.id, row.name]),
  );
  const myGoalRows = tx
    .select()
    .from(goals)
    .where(eq(goals.memberId, id))
    .orderBy(asc(goals.createdAt))
    .all();
  const goalTaskRows =
    myGoalRows.length > 0
      ? tx
          .select()
          .from(goalTasks)
          .where(
            inArray(
              goalTasks.goalId,
              myGoalRows.map((row) => row.id),
            ),
          )
          .all()
      : [];
  const tasksByGoal = new Map<string, string[]>();
  for (const link of goalTaskRows) {
    const list = tasksByGoal.get(link.goalId) ?? [];
    list.push(link.taskId);
    tasksByGoal.set(link.goalId, list);
  }
  const mySeasonGoals = myGoalRows.map((row) => ({
    id: row.id,
    seasonName: row.seasonId ? (seasonNames.get(row.seasonId) ?? null) : null,
    title: row.title,
    note: row.note,
    sharedWithLeads: row.sharedWithLeads,
    linkedTaskIds: tasksByGoal.get(row.id) ?? [],
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  }));

  const myOneOnOneRows = tx
    .select()
    .from(oneOnOnes)
    .where(or(eq(oneOnOnes.leadId, id), eq(oneOnOnes.memberId, id)))
    .orderBy(asc(oneOnOnes.date), asc(oneOnOnes.createdAt))
    .all();
  const actionItemRows =
    myOneOnOneRows.length > 0
      ? tx
          .select()
          .from(oneOnOneActionItems)
          .where(
            inArray(
              oneOnOneActionItems.oneOnOneId,
              myOneOnOneRows.map((row) => row.id),
            ),
          )
          .orderBy(asc(oneOnOneActionItems.createdAt))
          .all()
      : [];
  const itemsByMeeting = new Map<
    string,
    { id: string; text: string; taskId: string | null; createdAt: string }[]
  >();
  for (const item of actionItemRows) {
    const list = itemsByMeeting.get(item.oneOnOneId) ?? [];
    list.push({
      id: item.id,
      text: item.text,
      taskId: item.taskId,
      createdAt: iso(item.createdAt),
    });
    itemsByMeeting.set(item.oneOnOneId, list);
  }
  const myOneOnOnes: MemberChapterExport['oneOnOnes'] = myOneOnOneRows.map((row) => {
    const isLead = row.leadId === id;
    const otherId = isLead ? row.memberId : row.leadId;
    return {
      id: row.id,
      withMember: nameOf(otherId) ?? formerMemberName,
      roleInMeeting: isLead ? 'lead' : 'member',
      date: row.date,
      agenda: row.agenda,
      notes: row.notes,
      actionItems: itemsByMeeting.get(row.id) ?? [],
      createdAt: iso(row.createdAt),
      updatedAt: iso(row.updatedAt),
    };
  });

  const allOpportunities = tx
    .select()
    .from(opportunities)
    .orderBy(asc(opportunities.createdAt))
    .all();
  const oppById = new Map(allOpportunities.map((row) => [row.id, row]));
  const myPostedOpportunities = allOpportunities
    .filter((row) => row.postedById === id)
    .map((row) => ({
      id: row.id,
      title: row.title,
      kind: row.kind,
      link: row.link,
      closingDate: row.closingDate,
      createdAt: iso(row.createdAt),
    }));
  const mySavedOpportunities = tx
    .select()
    .from(opportunitySaves)
    .where(eq(opportunitySaves.memberId, id))
    .orderBy(asc(opportunitySaves.createdAt))
    .all()
    .flatMap((row) => {
      const opp = oppById.get(row.opportunityId);
      if (!opp) return [];
      return [
        {
          opportunityId: opp.id,
          title: opp.title,
          kind: opp.kind,
          link: opp.link,
          savedAt: iso(row.createdAt),
        },
      ];
    });

  const myFeedback = tx
    .select()
    .from(feedback)
    .where(eq(feedback.memberId, id))
    .orderBy(asc(feedback.createdAt))
    .all()
    .map((row) => ({
      id: row.id,
      kind: row.kind,
      body: row.body,
      page: row.page,
      appVersion: row.appVersion,
      status: row.status,
      reply: row.reply,
      repliedAt: maybeIso(row.repliedAt),
      shareNameWithMaintainers: row.shareNameWithMaintainers,
      passedToMaintainersAt: maybeIso(row.passedToMaintainersAt),
      createdAt: iso(row.createdAt),
    }));

  const myNotifications = [
    ...tx
      .select()
      .from(notifications)
      .where(eq(notifications.memberId, id))
      .all()
      .map((row) => ({
        id: row.id,
        category: 'task' as const,
        kind: row.kind,
        referenceId: row.taskId,
        by: nameOf(row.byId),
        read: row.read,
        createdAt: iso(row.createdAt),
      })),
    ...tx
      .select()
      .from(eventReminders)
      .where(eq(eventReminders.memberId, id))
      .all()
      .map((row) => ({
        id: row.id,
        category: 'event-reminder' as const,
        kind: 'event-reminder',
        referenceId: row.eventId,
        by: null,
        read: row.read,
        createdAt: iso(row.createdAt),
      })),
    ...tx
      .select()
      .from(feedbackNotifications)
      .where(eq(feedbackNotifications.memberId, id))
      .all()
      .map((row) => ({
        id: row.id,
        category: 'feedback' as const,
        kind: row.status,
        referenceId: row.feedbackId,
        by: nameOf(row.byId),
        read: row.read,
        createdAt: iso(row.createdAt),
      })),
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const disabledKinds = tx
    .select({ kind: mailOff.kind })
    .from(mailOff)
    .where(eq(mailOff.memberId, id))
    .all()
    .map((row) => row.kind)
    .sort();
  const digestRow = tx.select().from(digestSchedule).where(eq(digestSchedule.memberId, id)).get();

  return {
    version: 1,
    exportedAt: iso(now),
    chapter,
    profile: {
      id: member.id,
      name: member.name,
      role: member.role,
      status: member.status,
      email: member.email,
      line: member.line,
      work: member.work,
      skills: member.skills,
      wants: member.wants,
      timeZone: member.timeZone,
      showEmail: member.showEmail,
      showWorking: member.showWorking,
      photo: photoRow ? { id: photoRow.id, createdAt: iso(photoRow.createdAt) } : null,
      createdAt: iso(member.createdAt),
      updatedAt: maybeIso(member.updatedAt),
    },
    teams: myTeams,
    joinRequests: myJoinRequests,
    onboardingProgress: myOnboarding,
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
    publications: myPublications,
    feedActivity: myFeedActivity,
    events: {
      owned: myOwnedEvents,
      signups: mySignups,
      attended: myAttendance,
      crewRoles: myCrewRoles,
    },
    proposals: myProposals,
    proposalComments: myProposalComments,
    playbooks: myPlaybooks,
    playbookSuggestions: [...suggestionMap.values()],
    fileLinksAdded: myFileLinks,
    focusSessions: myFocusSessions,
    weeklyFocusGoalHours: myWeeklyGoal,
    xp: {
      total: totalXp,
      entries: myXpRows.map((row) => ({
        id: row.id,
        amount: row.amount,
        kind: row.kind,
        taskId: row.taskId,
        eventId: row.eventId,
        reason: row.reason,
        by: nameOf(row.byId),
        createdAt: iso(row.createdAt),
      })),
    },
    rankChoice: myRankChoice,
    perkRequests: myPerkRequests,
    growthRecord: {
      entries: myRecordEntries,
      sharedWithLeads: myRecordShares,
      roleHistory: myRoleHistory,
    },
    seasonGoals: mySeasonGoals,
    oneOnOnes: myOneOnOnes,
    opportunities: {
      posted: myPostedOpportunities,
      saved: mySavedOpportunities,
    },
    feedback: myFeedback,
    notifications: myNotifications,
    mailPreferences: {
      disabledKinds,
      digestSchedule: digestRow
        ? {
            zone: digestRow.zone,
            dueAt: iso(digestRow.dueAt),
            lastWeek: digestRow.lastWeek,
          }
        : null,
    },
  };
}

export type DeleteOwnAccountAnswer =
  | { memberId: string; oldEmail: string | null; placesChanged: boolean; relisted: boolean }
  | { refused: 'lastLead' };

/**
 * Self-deletes a member's account inside one chapter transaction (story 12.4, AC2).
 * Refuses with `lastLead` if they are the chapter's sole active lead.
 * Otherwise replaces their display name with `"Former member"`, scrubs all profile PII, erases
 * all private member records, keeps past shared items intact under `"Former member"`, and records
 * a zero-PII audit entry (`account-deleted`).
 */
export function deleteMemberOwnAccount(
  tx: Transaction,
  member: MemberRow,
  now: Date,
): DeleteOwnAccountAnswer {
  const everybody = tx.select().from(members).all();
  if (
    leavesNoLead(
      everybody.filter((row) => row.id === member.id || Boolean(row.name)),
      member,
      { status: 'removed' },
    )
  ) {
    return { refused: 'lastLead' };
  }

  const id = member.id;
  const oldEmail = member.email;

  const { relisted } = relisting(tx, id, now, () => {
    tx.update(members)
      .set({
        userId: `deleted:${id}`,
        name: formerMemberName,
        status: 'removed',
        email: null,
        line: '',
        work: '',
        skills: [],
        wants: [],
        timeZone: null,
        showEmail: false,
        showWorking: true,
        redemptionRef: null,
        updatedAt: now,
      })
      .where(eq(members.id, id))
      .run();
  });

  const placesChanged = leaveFutureEvents(tx, id, now);
  releaseFutureRoles(tx, id, now);
  tx.update(signups).set({ deviceZone: null }).where(eq(signups.memberId, id)).run();
  tx.update(tasks).set({ snoozedUntil: null }).where(eq(tasks.holderId, id)).run();

  const privateMemberTables = [
    photos,
    teamMembers,
    joinRequests,
    onboardingProgress,
    focusSessions,
    weeklyGoals,
    rankChoices,
    perkRequests,
    opportunitySaves,
    notifications,
    eventReminders,
    feedbackNotifications,
    feedback,
    recordEntries,
    recordShares,
    memberRoleHistory,
    mailOff,
    mailPreferenceRevisions,
    mailQueue,
    digestSchedule,
  ];
  for (const table of privateMemberTables) {
    tx.delete(table).where(eq(table.memberId, id)).run();
  }
  tx.delete(playbookSuggestions).where(eq(playbookSuggestions.recipient, id)).run();
  tx.delete(recordShares).where(eq(recordShares.leadId, id)).run();
  tx.delete(xpLedger)
    .where(and(eq(xpLedger.memberId, id), eq(xpLedger.kind, 'focus')))
    .run();
  tx.update(feedback).set({ repliedBy: null }).where(eq(feedback.repliedBy, id)).run();
  tx.update(teams).set({ coordinatorId: null }).where(eq(teams.coordinatorId, id)).run();
  clearMemberGoals(tx, id);
  removeOneOnOnesOfMember(tx, id);
  unassignPartnersOfMember(tx, id);
  tx.delete(importRequests).where(eq(importRequests.actorId, id)).run();
  clearFileLinkAuthor(tx, id);
  if (oldEmail) {
    tx.delete(invitations).where(eq(invitations.email, oldEmail)).run();
  }

  tx.insert(auditLog)
    .values({
      id: crypto.randomUUID(),
      memberId: id,
      kind: 'account-deleted',
      detail: { accountDeleted: true },
      createdAt: now,
    })
    .run();

  return { memberId: id, oldEmail, placesChanged, relisted };
}

/**
 * Exports shared chapter content for an active chapter lead (story 12.4, AC3).
 * Strictly excludes all private data: focus sessions, private goals, 1:1s, growth records,
 * member emails, pending invitation emails, Slack webhooks, feedback, and partner personal contact PII.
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
  const nameOf = (memberId: string | null) =>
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

  const publishedPosts = tx
    .select()
    .from(publications)
    .where(isNotNull(publications.publishedAt))
    .all();
  const feedRows = tx.select().from(feedFeedback).orderBy(asc(feedFeedback.createdAt)).all();
  const cheersByItem = new Map<string, number>();
  const commentsByItem = new Map<string, { author: string; body: string; createdAt: string }[]>();
  for (const row of feedRows) {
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

  const { settings: currentSettings, history } = settingsWithHistory(tx, chapter.name);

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
    events: publishedEvents.map((row) => ({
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
    })),
    feed: publishedPosts.map((row) => {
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
    }),
    fileLinks: tx
      .select()
      .from(fileLinks)
      .orderBy(asc(fileLinks.createdAt))
      .all()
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
    history: history.map((entry) => ({
      id: entry.id,
      by: entry.by,
      at: entry.at,
      kind: 'setting' in entry ? 'setting' : entry.kind,
    })),
  };
}
