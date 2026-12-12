import { addDays, can, dateIn, firstInstantOfDate, type Notifications } from '@nucleate/shared';
import {
  isNextStepOverdue,
  isRenewalReminderDue,
  partnerRenewalReminderDays,
} from '@nucleate/shared/partners';
import { and, count, desc, eq, gt, isNotNull, lte, min } from 'drizzle-orm';
import { clock } from '../clock';
import type { Transaction } from './chapter-store';
import { members, partnerReminders, partners, teamMembers, teams } from './schema';
import { settingsForTasks } from './settings';

type MemberRow = typeof members.$inferSelect;
const partnershipsKey = 'partnerships';
const retention = 90 * 86_400_000;
const cutoff = (now: Date) => new Date(now.getTime() - retention);

/** Reads honour the 90-day notification retention cutoff even before the next alarm runs. */
export const currentPartnerReminder = () => gt(partnerReminders.createdAt, cutoff(clock.now()));

export const expirePartnerReminders = (tx: Transaction, now: Date) =>
  tx
    .delete(partnerReminders)
    .where(lte(partnerReminders.createdAt, cutoff(now)))
    .returning({ id: partnerReminders.memberId })
    .all();

function partnershipsMemberIds(tx: Transaction): Set<string> {
  return new Set(
    tx
      .select({ memberId: teamMembers.memberId })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(eq(teams.nameKey, partnershipsKey))
      .all()
      .map(({ memberId }) => memberId),
  );
}

function actorMaySeePartners(tx: Transaction, actor: MemberRow): boolean {
  const onPartnershipsTeam =
    tx
      .select({ memberId: teamMembers.memberId })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(and(eq(teamMembers.memberId, actor.id), eq(teams.nameKey, partnershipsKey)))
      .get() !== undefined;
  return can(actor, 'see-partners', { onPartnershipsTeam });
}

/**
 * Evaluates partner overdue next steps (AC2) and 60-day renewal reminders (AC3) at `now`,
 * inserting deduplicated reminders for active owners who currently hold `see-partners` access,
 * and returns the earliest future alarm moment strictly after `now`.
 */
export function remindAboutPartners(tx: Transaction, now: Date): Date | undefined {
  const { timeZone } = settingsForTasks(tx);
  const today = dateIn(now, timeZone);
  const oldest = tx
    .select({ at: min(partnerReminders.createdAt) })
    .from(partnerReminders)
    .get()?.at;
  let wake = oldest ? new Date(oldest.getTime() + retention) : undefined;
  const later = (moment: Date) => {
    if (moment.getTime() > now.getTime() && (!wake || moment < wake)) wake = moment;
  };

  const rows = tx
    .select({
      partnerId: partners.id,
      stage: partners.stage,
      nextStepDate: partners.nextStepDate,
      renewalDate: partners.renewalDate,
      ownerId: members.id,
      ownerRole: members.role,
    })
    .from(partners)
    .innerJoin(members, eq(members.id, partners.ownerId))
    .where(and(isNotNull(partners.ownerId), eq(members.status, 'active')))
    .all();

  if (rows.length === 0) return wake && wake > now ? wake : undefined;
  const onTeam = partnershipsMemberIds(tx);

  for (const row of rows) {
    const allowed = can({ id: row.ownerId, role: row.ownerRole }, 'see-partners', {
      onPartnershipsTeam: onTeam.has(row.ownerId),
    });
    if (!allowed) continue;

    // AC2: Overdue next step notification (excludes Lost partners).
    if (row.stage !== 'lost' && row.nextStepDate) {
      if (isNextStepOverdue(row.stage, row.nextStepDate, today)) {
        const inserted = tx
          .insert(partnerReminders)
          .values({
            id: crypto.randomUUID(),
            partnerId: row.partnerId,
            memberId: row.ownerId,
            kind: 'next_step_overdue',
            targetDate: row.nextStepDate,
            createdAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: partnerReminders.id })
          .all();
        if (inserted.length > 0) later(new Date(now.getTime() + retention));
      } else {
        later(firstInstantOfDate(addDays(row.nextStepDate, 1), timeZone));
      }
    }

    // AC3: 60-day renewal reminder for committed partners.
    if (row.stage === 'committed' && row.renewalDate) {
      if (isRenewalReminderDue(row.stage, row.renewalDate, today)) {
        const inserted = tx
          .insert(partnerReminders)
          .values({
            id: crypto.randomUUID(),
            partnerId: row.partnerId,
            memberId: row.ownerId,
            kind: 'renewal_soon',
            targetDate: row.renewalDate,
            createdAt: now,
          })
          .onConflictDoNothing()
          .returning({ id: partnerReminders.id })
          .all();
        if (inserted.length > 0) later(new Date(now.getTime() + retention));
      } else {
        const triggerDay = addDays(row.renewalDate, -partnerRenewalReminderDays);
        if (today < triggerDay) {
          later(firstInstantOfDate(triggerDay, timeZone));
        }
      }
    }
  }

  return wake && wake > now ? wake : undefined;
}

/** Partner reminder notices visible to `actor`; returns empty if `actor` lacks `see-partners`. */
export function partnerNotices(
  tx: Transaction,
  actor: MemberRow,
  limit: number,
  unread: boolean,
): Notifications['notifications'] {
  if (!actorMaySeePartners(tx, actor)) return [];
  return tx
    .select({
      id: partnerReminders.id,
      kind: partnerReminders.kind,
      targetDate: partnerReminders.targetDate,
      at: partnerReminders.createdAt,
      partnerId: partners.id,
      partnerName: partners.name,
    })
    .from(partnerReminders)
    .innerJoin(partners, eq(partners.id, partnerReminders.partnerId))
    .where(
      and(
        eq(partnerReminders.memberId, actor.id),
        currentPartnerReminder(),
        unread ? eq(partnerReminders.read, false) : undefined,
      ),
    )
    .orderBy(desc(partnerReminders.createdAt), partnerReminders.id)
    .limit(limit)
    .all()
    .map((row) => ({
      id: 'partner:' + row.id,
      kind:
        row.kind === 'next_step_overdue'
          ? ('partner-next-step-overdue' as const)
          : ('partner-renewal-soon' as const),
      at: row.at.toISOString(),
      dueDate: row.targetDate,
      subject: { kind: 'partner' as const, id: row.partnerId, title: row.partnerName },
    }));
}

/** Unread partner reminder count for `actor`; returns 0 if `actor` lacks `see-partners`. */
export function unreadPartnerReminderCount(tx: Transaction, actor: MemberRow): number {
  if (!actorMaySeePartners(tx, actor)) return 0;
  return (
    tx
      .select({ n: count() })
      .from(partnerReminders)
      .where(
        and(
          eq(partnerReminders.memberId, actor.id),
          eq(partnerReminders.read, false),
          currentPartnerReminder(),
        ),
      )
      .get()?.n ?? 0
  );
}

/** Marks a single partner reminder read and returns its partner target when `actor` still has access. */
export function openPartnerReminder(
  tx: Transaction,
  actor: MemberRow,
  reminderId: string,
): { kind: 'partner'; id: string } | undefined {
  if (!actorMaySeePartners(tx, actor)) return undefined;
  const [notice] = tx
    .update(partnerReminders)
    .set({ read: true })
    .where(
      and(
        eq(partnerReminders.memberId, actor.id),
        eq(partnerReminders.id, reminderId),
        currentPartnerReminder(),
      ),
    )
    .returning({ id: partnerReminders.partnerId })
    .all();
  return notice && { kind: 'partner' as const, id: notice.id };
}
