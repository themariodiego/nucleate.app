import { leavesNoLead } from '@nucleate/shared';
import { formerMemberName } from '@nucleate/shared/privacy-data';
import { and, eq } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { releaseFutureRoles } from './crew';
import { leaveFutureEvents } from './events';
import { clearFileLinkAuthor } from './file-links';
import { clearMemberGoals } from './goals';
import { removeOneOnOnesOfMember } from './one-on-ones';
import { unassignPartnersOfMember } from './partners';
import type { MemberRow } from './privacy-data-helpers';
import {
  auditLog,
  digestSchedule,
  eventReminders,
  feedback,
  feedbackNotifications,
  focusSessions,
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
  opportunitySaves,
  perkRequests,
  photos,
  playbookSuggestions,
  rankChoices,
  recordEntries,
  recordShares,
  releaseNoteOptIns,
  signups,
  tasks,
  teamMembers,
  teams,
  weeklyGoals,
  xpLedger,
} from './schema';
import { relisting } from './working';

export type DeleteOwnAccountAnswer =
  | { memberId: string; oldEmail: string | null; placesChanged: boolean; relisted: boolean }
  | { refused: 'lastLead' };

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
  releaseNoteOptIns,
] as const;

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
