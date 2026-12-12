import { can, dateIn, type ShownMember } from '@nucleate/shared';
import {
  isContactStale,
  isNextStepOverdue,
  isRenewalReminderDue,
  partnerNameKey,
  sortPartnerSummaries,
  type AddPartnerContact,
  type AddPartnerContactLog,
  type NewPartner,
  type PartnerChange,
  type PartnerDetail,
  type PartnerRefusal,
  type PartnersList,
  type PartnerSummary,
} from '@nucleate/shared/partners';
import { and, asc, desc, eq, ne } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive, shownMembers } from './members';
import {
  members,
  partnerContactLogs,
  partnerContacts,
  partnerReminders,
  partnerRequests,
  partners,
  teamMembers,
  teams,
} from './schema';
import { settingsForPartners } from './settings';

type MemberRow = typeof members.$inferSelect;
const partnershipsKey = 'partnerships';

/** Whether an active chapter member belongs to the chapter's Partnerships team. */
export function isOnPartnershipsTeam(tx: Transaction, memberId: string): boolean {
  return (
    tx
      .select({ memberId: teamMembers.memberId })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(and(eq(teamMembers.memberId, memberId), eq(teams.nameKey, partnershipsKey)))
      .get() !== undefined
  );
}

const maySee = (tx: Transaction, actor: MemberRow) =>
  can(actor, 'see-partners', { onPartnershipsTeam: isOnPartnershipsTeam(tx, actor.id) });

const mayManage = (tx: Transaction, actor: MemberRow) =>
  can(actor, 'manage-partners', { onPartnershipsTeam: isOnPartnershipsTeam(tx, actor.id) });

export function eligibleOwners(tx: Transaction): ShownMember[] {
  const onTeam = new Set(
    tx
      .select({ memberId: teamMembers.memberId })
      .from(teamMembers)
      .innerJoin(teams, eq(teams.id, teamMembers.teamId))
      .where(eq(teams.nameKey, partnershipsKey))
      .all()
      .map(({ memberId }) => memberId),
  );
  const rows = tx
    .select({ id: members.id, role: members.role })
    .from(members)
    .where(and(isActive, ne(members.name, '')))
    .orderBy(asc(members.name), asc(members.id))
    .all()
    .filter((row) => can(row, 'manage-partners', { onPartnershipsTeam: onTeam.has(row.id) }));
  const named = shownMembers(
    tx,
    rows.map(({ id }) => id),
  );
  return rows
    .map(({ id }) => named.get(id))
    .filter((person): person is ShownMember => person !== undefined);
}

export function summarizePartners(tx: Transaction, today: string): PartnerSummary[] {
  const rows = tx
    .select()
    .from(partners)
    .orderBy(desc(partners.updatedAt), asc(partners.name), asc(partners.id))
    .all();
  const contacts = tx.select().from(partnerContacts).all();
  const counts = new Map<string, { total: number; stale: number }>();
  for (const contact of contacts) {
    const entry = counts.get(contact.partnerId) ?? { total: 0, stale: 0 };
    entry.total++;
    if (isContactStale(contact.lastContactedAt, contact.createdAt.toISOString(), today)) {
      entry.stale++;
    }
    counts.set(contact.partnerId, entry);
  }
  const ownerIds = rows.map(({ ownerId }) => ownerId).filter((id): id is string => id !== null);
  const ownersById = shownMembers(tx, ownerIds);
  const summaries = rows.map((row) => {
    const stat = counts.get(row.id) ?? { total: 0, stale: 0 };
    return {
      id: row.id,
      name: row.name,
      stage: row.stage,
      ask: row.ask,
      tier: row.tier,
      owner: row.ownerId ? (ownersById.get(row.ownerId) ?? null) : null,
      nextStep: row.nextStep,
      nextStepDate: row.nextStepDate,
      nextStepOverdue: isNextStepOverdue(row.stage, row.nextStepDate, today),
      renewalDate: row.renewalDate,
      renewalSoon: isRenewalReminderDue(row.stage, row.renewalDate, today),
      contactCount: stat.total,
      staleContactCount: stat.stale,
      updatedAt: row.updatedAt.toISOString(),
    };
  });
  return sortPartnerSummaries(summaries);
}

export function partnersListFor(
  tx: Transaction,
  actor: MemberRow,
  now: Date,
): PartnersList | undefined {
  if (!maySee(tx, actor)) return undefined;
  const { timeZone, currency } = settingsForPartners(tx);
  const today = dateIn(now, timeZone);
  return {
    memberId: actor.id,
    timeZone,
    currency,
    today,
    partners: summarizePartners(tx, today),
    owners: eligibleOwners(tx),
  };
}

export function partnerDetailFor(
  tx: Transaction,
  actor: MemberRow,
  partnerId: string,
  now: Date,
): PartnerDetail | undefined {
  if (!maySee(tx, actor)) return undefined;
  const row = tx.select().from(partners).where(eq(partners.id, partnerId)).get();
  if (!row) return undefined;
  const { timeZone, currency } = settingsForPartners(tx);
  const today = dateIn(now, timeZone);
  const contacts = tx
    .select()
    .from(partnerContacts)
    .where(eq(partnerContacts.partnerId, row.id))
    .orderBy(asc(partnerContacts.createdAt), asc(partnerContacts.id))
    .all();
  const logs = tx
    .select()
    .from(partnerContactLogs)
    .where(eq(partnerContactLogs.partnerId, row.id))
    .orderBy(
      desc(partnerContactLogs.contactDate),
      desc(partnerContactLogs.createdAt),
      desc(partnerContactLogs.id),
    )
    .all();
  const memberIds = [
    ...(row.ownerId ? [row.ownerId] : []),
    ...logs.map((entry) => entry.loggedByMemberId),
  ];
  const peopleById = shownMembers(tx, memberIds);
  return {
    memberId: actor.id,
    timeZone,
    currency,
    today,
    partner: {
      id: row.id,
      name: row.name,
      stage: row.stage,
      ask: row.ask,
      owner: row.ownerId ? (peopleById.get(row.ownerId) ?? null) : null,
      tier: row.tier,
      supportKind: row.supportKind,
      supportAmountMinor: row.supportAmountMinor,
      supportCurrency: row.supportCurrency,
      supportInKind: row.supportInKind,
      promises: row.promises,
      renewalDate: row.renewalDate,
      renewalSoon: isRenewalReminderDue(row.stage, row.renewalDate, today),
      nextStep: row.nextStep,
      nextStepDate: row.nextStepDate,
      nextStepOverdue: isNextStepOverdue(row.stage, row.nextStepDate, today),
      contacts: contacts.map((c) => ({
        id: c.id,
        name: c.name,
        role: c.role,
        email: c.email,
        source: c.source,
        lastContactedAt: c.lastContactedAt,
        flaggedForDeletion: isContactStale(c.lastContactedAt, c.createdAt.toISOString(), today),
        createdAt: c.createdAt.toISOString(),
      })),
      contactLogs: logs.map((entry) => ({
        id: entry.id,
        contactDate: entry.contactDate,
        summary: entry.summary,
        loggedBy: peopleById.get(entry.loggedByMemberId) ?? null,
        createdAt: entry.createdAt.toISOString(),
      })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    },
    owners: eligibleOwners(tx),
  };
}

export function createPartner(
  tx: Transaction,
  actor: MemberRow,
  asked: NewPartner,
  now: Date,
): PartnerDetail | { refused: PartnerRefusal } | undefined {
  if (!mayManage(tx, actor)) return undefined;
  const prior = tx
    .select()
    .from(partnerRequests)
    .where(
      and(
        eq(partnerRequests.actorId, actor.id),
        eq(partnerRequests.kind, 'create'),
        eq(partnerRequests.requestId, asked.requestId),
      ),
    )
    .get();
  if (prior) {
    return partnerDetailFor(tx, actor, prior.resultId, now);
  }
  const ownerIds = new Set(eligibleOwners(tx).map(({ id }) => id));
  if (!ownerIds.has(asked.ownerId)) return { refused: 'noOwner' };
  const nameKey = partnerNameKey(asked.name);
  if (tx.select({ id: partners.id }).from(partners).where(eq(partners.nameKey, nameKey)).get()) {
    return { refused: 'duplicate' };
  }
  const id = crypto.randomUUID();
  tx.insert(partners)
    .values({
      id,
      name: asked.name,
      nameKey,
      stage: asked.stage,
      ask: asked.ask,
      ownerId: asked.ownerId,
      nextStep: asked.nextStep,
      nextStepDate: asked.nextStepDate,
      createdById: actor.id,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  for (const contact of asked.contacts) {
    tx.insert(partnerContacts)
      .values({
        id: crypto.randomUUID(),
        partnerId: id,
        name: contact.name,
        role: contact.role,
        email: contact.email,
        source: contact.source,
        lastContactedAt: contact.lastContactedAt ?? null,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }
  tx.insert(partnerRequests)
    .values({
      actorId: actor.id,
      kind: 'create',
      requestId: asked.requestId,
      partnerId: id,
      resultId: id,
      createdAt: now,
    })
    .run();
  return partnerDetailFor(tx, actor, id, now);
}

const hasCommitmentPatch = (change: PartnerChange) =>
  change.tier !== undefined ||
  change.supportKind !== undefined ||
  change.supportAmountMinor !== undefined ||
  change.supportCurrency !== undefined ||
  change.supportInKind !== undefined ||
  change.promises !== undefined ||
  change.renewalDate !== undefined;

function resolvedSupportPatch(
  row: typeof partners.$inferSelect,
  change: PartnerChange,
  chapterCurrency: string,
): Partial<typeof partners.$inferInsert> {
  if (change.supportKind === undefined) {
    const next: Partial<typeof partners.$inferInsert> = {};
    if (change.supportAmountMinor !== undefined)
      next.supportAmountMinor = change.supportAmountMinor;
    if (change.supportCurrency !== undefined) next.supportCurrency = change.supportCurrency;
    if (change.supportInKind !== undefined) next.supportInKind = change.supportInKind;
    return next;
  }
  if (change.supportKind === null) {
    return {
      supportKind: null,
      supportAmountMinor: null,
      supportCurrency: null,
      supportInKind: '',
    };
  }
  if (change.supportKind === 'money') {
    return {
      supportKind: 'money',
      supportAmountMinor: change.supportAmountMinor ?? null,
      supportCurrency: change.supportCurrency ?? row.supportCurrency ?? chapterCurrency,
      supportInKind: '',
    };
  }
  if (change.supportKind === 'in_kind') {
    return {
      supportKind: 'in_kind',
      supportAmountMinor: null,
      supportCurrency: null,
      supportInKind: change.supportInKind ?? '',
    };
  }
  return {
    supportKind: 'both',
    supportAmountMinor: change.supportAmountMinor ?? null,
    supportCurrency: change.supportCurrency ?? row.supportCurrency ?? chapterCurrency,
    supportInKind: change.supportInKind ?? '',
  };
}

export function updatePartner(
  tx: Transaction,
  actor: MemberRow,
  partnerId: string,
  change: PartnerChange,
  now: Date,
): PartnerDetail | { refused: PartnerRefusal } | undefined {
  if (!mayManage(tx, actor)) return undefined;
  const row = tx.select().from(partners).where(eq(partners.id, partnerId)).get();
  if (!row) return undefined;
  const effectiveStage = change.stage ?? row.stage;
  if (hasCommitmentPatch(change) && effectiveStage !== 'committed') {
    return { refused: 'notCommitted' };
  }
  if (change.ownerId !== undefined && change.ownerId !== null) {
    const ownerIds = new Set(eligibleOwners(tx).map(({ id }) => id));
    if (!ownerIds.has(change.ownerId)) return { refused: 'noOwner' };
  }
  let nextNameKey: string | undefined;
  if (change.name !== undefined) {
    nextNameKey = partnerNameKey(change.name);
    const clash = tx
      .select({ id: partners.id })
      .from(partners)
      .where(and(eq(partners.nameKey, nextNameKey), ne(partners.id, row.id)))
      .get();
    if (clash) return { refused: 'duplicate' };
  }
  const { currency } = settingsForPartners(tx);
  const supportPatch = resolvedSupportPatch(row, change, currency);
  tx.update(partners)
    .set({
      ...(change.name !== undefined && { name: change.name, nameKey: nextNameKey }),
      ...(change.ask !== undefined && { ask: change.ask }),
      ...(change.ownerId !== undefined && { ownerId: change.ownerId }),
      ...(change.stage !== undefined && { stage: change.stage }),
      ...(change.nextStep !== undefined && { nextStep: change.nextStep }),
      ...(change.nextStepDate !== undefined && { nextStepDate: change.nextStepDate }),
      ...(change.tier !== undefined && { tier: change.tier }),
      ...supportPatch,
      ...(change.promises !== undefined && { promises: change.promises }),
      ...(change.renewalDate !== undefined && { renewalDate: change.renewalDate }),
      updatedAt: now,
    })
    .where(eq(partners.id, row.id))
    .run();
  return partnerDetailFor(tx, actor, row.id, now);
}

export function addPartnerContact(
  tx: Transaction,
  actor: MemberRow,
  partnerId: string,
  asked: AddPartnerContact,
  now: Date,
): PartnerDetail | undefined {
  if (!mayManage(tx, actor)) return undefined;
  const row = tx.select({ id: partners.id }).from(partners).where(eq(partners.id, partnerId)).get();
  if (!row) return undefined;
  const prior = tx
    .select()
    .from(partnerRequests)
    .where(
      and(
        eq(partnerRequests.actorId, actor.id),
        eq(partnerRequests.kind, 'contact'),
        eq(partnerRequests.requestId, asked.requestId),
      ),
    )
    .get();
  if (prior) {
    if (prior.partnerId !== row.id) return undefined;
    return partnerDetailFor(tx, actor, row.id, now);
  }
  const contactId = crypto.randomUUID();
  tx.insert(partnerContacts)
    .values({
      id: contactId,
      partnerId: row.id,
      name: asked.name,
      role: asked.role,
      email: asked.email,
      source: asked.source,
      lastContactedAt: asked.lastContactedAt ?? null,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  tx.update(partners).set({ updatedAt: now }).where(eq(partners.id, row.id)).run();
  tx.insert(partnerRequests)
    .values({
      actorId: actor.id,
      kind: 'contact',
      requestId: asked.requestId,
      partnerId: row.id,
      resultId: contactId,
      createdAt: now,
    })
    .run();
  return partnerDetailFor(tx, actor, row.id, now);
}

export function deletePartnerContact(
  tx: Transaction,
  actor: MemberRow,
  partnerId: string,
  contactId: string,
  now: Date,
): PartnerDetail | undefined {
  if (!mayManage(tx, actor)) return undefined;
  const row = tx.select({ id: partners.id }).from(partners).where(eq(partners.id, partnerId)).get();
  if (!row) return undefined;
  const deleted = tx
    .delete(partnerContacts)
    .where(and(eq(partnerContacts.id, contactId), eq(partnerContacts.partnerId, row.id)))
    .returning({ id: partnerContacts.id })
    .get();
  if (!deleted) return undefined;
  tx.update(partners).set({ updatedAt: now }).where(eq(partners.id, row.id)).run();
  return partnerDetailFor(tx, actor, row.id, now);
}

/** Records a contact interaction with its date, deduplicated per actor by `requestId` (story 10.5). */
export function addPartnerContactLog(
  tx: Transaction,
  actor: MemberRow,
  partnerId: string,
  asked: AddPartnerContactLog,
  now: Date,
): PartnerDetail | undefined {
  if (!mayManage(tx, actor)) return undefined;
  const row = tx.select({ id: partners.id }).from(partners).where(eq(partners.id, partnerId)).get();
  if (!row) return undefined;
  const prior = tx
    .select()
    .from(partnerRequests)
    .where(
      and(
        eq(partnerRequests.actorId, actor.id),
        eq(partnerRequests.kind, 'contact_log'),
        eq(partnerRequests.requestId, asked.requestId),
      ),
    )
    .get();
  if (prior) {
    if (prior.partnerId !== row.id) return undefined;
    return partnerDetailFor(tx, actor, row.id, now);
  }
  const logId = crypto.randomUUID();
  tx.insert(partnerContactLogs)
    .values({
      id: logId,
      partnerId: row.id,
      contactDate: asked.contactDate,
      summary: asked.summary,
      loggedByMemberId: actor.id,
      createdAt: now,
    })
    .run();
  tx.update(partners).set({ updatedAt: now }).where(eq(partners.id, row.id)).run();
  tx.insert(partnerRequests)
    .values({
      actorId: actor.id,
      kind: 'contact_log',
      requestId: asked.requestId,
      partnerId: row.id,
      resultId: logId,
      createdAt: now,
    })
    .run();
  return partnerDetailFor(tx, actor, row.id, now);
}

/** Unassigns partner ownership and drops reminders and idempotency keys when a member is removed. */
export function unassignPartnersOfMember(tx: Transaction, memberId: string): void {
  tx.update(partners).set({ ownerId: null }).where(eq(partners.ownerId, memberId)).run();
  tx.delete(partnerReminders).where(eq(partnerReminders.memberId, memberId)).run();
  tx.delete(partnerRequests).where(eq(partnerRequests.actorId, memberId)).run();
}
