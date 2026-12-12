import { can, dateIn } from '@nucleate/shared';
import {
  partnerNameKey,
  type ImportPartners,
  type ImportPartnersResult,
} from '@nucleate/shared/partners';
import { and, eq } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { eligibleOwners, isOnPartnershipsTeam, summarizePartners } from './partners';
import { members, partnerContacts, partnerRequests, partners } from './schema';
import { settingsForWeek } from './settings';

type MemberRow = typeof members.$inferSelect;

/**
 * Imports organisations and business contacts from a confirmed spreadsheet preview inside one
 * transaction. Matches existing organisations by normalised name key, uses `defaultSource` when a
 * contact row omits source provenance, and deduplicates retries via `partner_requests`.
 */
export function importPartners(
  tx: Transaction,
  actor: MemberRow,
  asked: ImportPartners,
  now: Date,
): ImportPartnersResult | undefined {
  if (!can(actor, 'manage-partners', { onPartnershipsTeam: isOnPartnershipsTeam(tx, actor.id) })) {
    return undefined;
  }
  const timeZone = settingsForWeek(tx).timeZone;
  const today = dateIn(now, timeZone);
  const prior = tx
    .select()
    .from(partnerRequests)
    .where(
      and(
        eq(partnerRequests.actorId, actor.id),
        eq(partnerRequests.kind, 'import'),
        eq(partnerRequests.requestId, asked.requestId),
      ),
    )
    .get();
  if (prior) {
    const [added = 0, updated = 0, contacts = 0] = prior.resultId.split(':').map(Number);
    return {
      memberId: actor.id,
      organisationsAdded: added,
      organisationsUpdated: updated,
      contactsAdded: contacts,
      partners: summarizePartners(tx, today),
    };
  }

  const existing = new Map(
    tx
      .select({ id: partners.id, nameKey: partners.nameKey, ask: partners.ask })
      .from(partners)
      .all()
      .map((row) => [row.nameKey, { id: row.id, ask: row.ask, fresh: false }]),
  );
  const ownerIds = new Set(eligibleOwners(tx).map(({ id }) => id));
  const defaultOwner = ownerIds.has(actor.id) ? actor.id : null;
  let organisationsAdded = 0;
  const updatedIds = new Set<string>();
  let contactsAdded = 0;

  for (const row of asked.rows) {
    const key = partnerNameKey(row.organisation);
    let org = existing.get(key);
    if (!org) {
      const id = crypto.randomUUID();
      const ownerId = row.ownerId && ownerIds.has(row.ownerId) ? row.ownerId : defaultOwner;
      tx.insert(partners)
        .values({
          id,
          name: row.organisation,
          nameKey: key,
          stage: row.stage,
          ask: row.ask,
          ownerId,
          createdById: actor.id,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      org = { id, ask: row.ask, fresh: true };
      existing.set(key, org);
      organisationsAdded++;
    } else {
      if (!org.fresh) updatedIds.add(org.id);
      const fillAsk = !org.ask && row.ask ? row.ask : undefined;
      if (fillAsk) org.ask = fillAsk;
      if (!org.fresh || fillAsk) {
        tx.update(partners)
          .set({ ...(fillAsk && { ask: fillAsk }), updatedAt: now })
          .where(eq(partners.id, org.id))
          .run();
      }
    }
    if (row.contactName) {
      tx.insert(partnerContacts)
        .values({
          id: crypto.randomUUID(),
          partnerId: org.id,
          name: row.contactName,
          role: row.contactRole,
          email: row.contactEmail,
          source: row.contactSource || asked.defaultSource,
          lastContactedAt: row.lastContactedAt ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      contactsAdded++;
    }
  }

  const summary = `${organisationsAdded}:${updatedIds.size}:${contactsAdded}`;
  tx.insert(partnerRequests)
    .values({
      actorId: actor.id,
      kind: 'import',
      requestId: asked.requestId,
      partnerId: null,
      resultId: summary,
      createdAt: now,
    })
    .run();
  return {
    memberId: actor.id,
    organisationsAdded,
    organisationsUpdated: updatedIds.size,
    contactsAdded,
    partners: summarizePartners(tx, today),
  };
}
