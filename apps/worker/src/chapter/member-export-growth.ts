import { formerMemberName } from '@nucleate/shared/privacy-data';
import { asc, eq, inArray, or } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { iso, type MemberChapterExport } from './privacy-data-helpers';
import {
  goals,
  goalTasks,
  memberRoleHistory,
  oneOnOneActionItems,
  oneOnOnes,
  opportunities,
  opportunitySaves,
  recordEntries,
  recordShares,
  seasons,
} from './schema';

export type MemberGrowthExport = Pick<
  MemberChapterExport,
  'growthRecord' | 'seasonGoals' | 'oneOnOnes' | 'opportunities'
>;

type NameLookup = (memberId: string | null) => string | null;

function collectMemberGoals(tx: Transaction, id: string): MemberGrowthExport['seasonGoals'] {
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
  return myGoalRows.map((row) => ({
    id: row.id,
    seasonName: row.seasonId ? (seasonNames.get(row.seasonId) ?? null) : null,
    title: row.title,
    note: row.note,
    sharedWithLeads: row.sharedWithLeads,
    linkedTaskIds: tasksByGoal.get(row.id) ?? [],
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  }));
}

function collectMemberOneOnOnes(
  tx: Transaction,
  id: string,
  nameOf: NameLookup,
): MemberGrowthExport['oneOnOnes'] {
  const myRows = tx
    .select()
    .from(oneOnOnes)
    .where(or(eq(oneOnOnes.leadId, id), eq(oneOnOnes.memberId, id)))
    .orderBy(asc(oneOnOnes.date), asc(oneOnOnes.createdAt))
    .all();
  const actionItemRows =
    myRows.length > 0
      ? tx
          .select()
          .from(oneOnOneActionItems)
          .where(
            inArray(
              oneOnOneActionItems.oneOnOneId,
              myRows.map((row) => row.id),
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
  return myRows.map((row) => {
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
}

function collectMemberOpportunities(
  tx: Transaction,
  id: string,
): MemberGrowthExport['opportunities'] {
  const allOpportunities = tx
    .select()
    .from(opportunities)
    .orderBy(asc(opportunities.createdAt))
    .all();
  const oppById = new Map(allOpportunities.map((row) => [row.id, row]));
  return {
    posted: allOpportunities
      .filter((row) => row.postedById === id)
      .map((row) => ({
        id: row.id,
        title: row.title,
        kind: row.kind,
        link: row.link,
        closingDate: row.closingDate,
        createdAt: iso(row.createdAt),
      })),
    saved: tx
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
      }),
  };
}

/** Collects one member's Growth records, season goals, 1:1s, and opportunities. */
export function exportMemberGrowth(
  tx: Transaction,
  id: string,
  nameOf: NameLookup,
): MemberGrowthExport {
  return {
    growthRecord: {
      entries: tx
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
        })),
      sharedWithLeads: tx
        .select()
        .from(recordShares)
        .where(eq(recordShares.memberId, id))
        .orderBy(asc(recordShares.createdAt))
        .all()
        .map((row) => ({
          leadName: nameOf(row.leadId) ?? formerMemberName,
          sharedAt: iso(row.createdAt),
        })),
      roleHistory: tx
        .select()
        .from(memberRoleHistory)
        .where(eq(memberRoleHistory.memberId, id))
        .orderBy(asc(memberRoleHistory.startedAt))
        .all()
        .map((row) => ({
          role: row.role,
          startedAt: iso(row.startedAt),
          endedAt: iso(row.endedAt),
        })),
    },
    seasonGoals: collectMemberGoals(tx, id),
    oneOnOnes: collectMemberOneOnOnes(tx, id, nameOf),
    opportunities: collectMemberOpportunities(tx, id),
  };
}
