import { asc, eq } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { iso, maybeIso, type MemberChapterExport } from './privacy-data-helpers';
import {
  digestSchedule,
  eventReminders,
  feedback,
  feedbackNotifications,
  focusSessions,
  mailOff,
  notifications,
  perkRequests,
  perks,
  rankChoices,
  weeklyGoals,
  xpLedger,
} from './schema';

export type MemberPersonalExport = Pick<
  MemberChapterExport,
  | 'focusSessions'
  | 'weeklyFocusGoalHours'
  | 'xp'
  | 'rankChoice'
  | 'perkRequests'
  | 'feedback'
  | 'notifications'
  | 'mailPreferences'
>;

type NameLookup = (memberId: string | null) => string | null;

function collectMemberNotifications(
  tx: Transaction,
  id: string,
  nameOf: NameLookup,
): MemberPersonalExport['notifications'] {
  return [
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
}

/** Collects one member's focus sessions, XP, perks, feedback, notifications, and mail preferences. */
export function exportMemberPersonal(
  tx: Transaction,
  id: string,
  nameOf: NameLookup,
): MemberPersonalExport {
  const myXpRows = tx
    .select()
    .from(xpLedger)
    .where(eq(xpLedger.memberId, id))
    .orderBy(asc(xpLedger.createdAt))
    .all();
  const perkNames = new Map(
    tx
      .select({ id: perks.id, name: perks.name })
      .from(perks)
      .all()
      .map((row) => [row.id, row.name]),
  );
  const digestRow = tx.select().from(digestSchedule).where(eq(digestSchedule.memberId, id)).get();

  return {
    focusSessions: tx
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
      })),
    weeklyFocusGoalHours:
      tx
        .select({ hours: weeklyGoals.hours })
        .from(weeklyGoals)
        .where(eq(weeklyGoals.memberId, id))
        .get()?.hours ?? null,
    xp: {
      total: myXpRows.reduce((sum, row) => sum + row.amount, 0),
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
    rankChoice:
      tx
        .select({ takingPart: rankChoices.takingPart })
        .from(rankChoices)
        .where(eq(rankChoices.memberId, id))
        .get()?.takingPart ?? null,
    perkRequests: tx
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
      })),
    feedback: tx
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
      })),
    notifications: collectMemberNotifications(tx, id, nameOf),
    mailPreferences: {
      disabledKinds: tx
        .select({ kind: mailOff.kind })
        .from(mailOff)
        .where(eq(mailOff.memberId, id))
        .all()
        .map((row) => row.kind)
        .sort(),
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
