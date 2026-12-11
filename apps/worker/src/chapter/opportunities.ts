import { can, dateIn, type Role } from '@nucleate/shared';
import {
  isOpportunityOpen,
  type NewOpportunity,
  type Opportunities,
  type Opportunity,
  type OpportunityRefusal,
} from '@nucleate/shared/opportunities';
import { and, asc, desc, eq, gte } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { shownMembers } from './members';
import { opportunities, opportunitySaves } from './schema';
import { settingsForWeek } from './settings';

interface Actor {
  id: string;
  role: Role;
}

/**
 * Open opportunities in this chapter for one active member, newest first. Only posts whose
 * closing date is today or later on the chapter's calendar are returned, and `saved` reflects
 * only the asking member's own bookmarks.
 */
export function opportunitiesFor(tx: Transaction, actor: Actor, now: Date): Opportunities {
  const { timeZone } = settingsForWeek(tx);
  const today = dateIn(now, timeZone);
  const rows = tx
    .select()
    .from(opportunities)
    .where(gte(opportunities.closingDate, today))
    .orderBy(desc(opportunities.createdAt), asc(opportunities.id))
    .all();
  const saved = new Set(
    tx
      .select({ opportunityId: opportunitySaves.opportunityId })
      .from(opportunitySaves)
      .where(eq(opportunitySaves.memberId, actor.id))
      .all()
      .map((row) => row.opportunityId),
  );
  const named = shownMembers(
    tx,
    rows.map((row) => row.postedById),
  );
  return {
    memberId: actor.id,
    timeZone,
    today,
    opportunities: rows.map((row): Opportunity => ({
      id: row.id,
      title: row.title,
      kind: row.kind,
      link: row.link,
      closingDate: row.closingDate,
      postedBy: named.get(row.postedById) ?? { id: row.postedById, name: '', photo: null },
      createdAt: row.createdAt.toISOString(),
      saved: saved.has(row.id),
    })),
  };
}

/**
 * Posts an opportunity under the client-generated id. Sent twice by the same member with the same
 * words it is idempotent; reusing an id with other words is refused (`changed`). A closing date
 * strictly before today on the chapter's calendar is refused (`past`).
 */
export function postOpportunity(
  tx: Transaction,
  actor: Actor,
  asked: NewOpportunity,
  now: Date,
): OpportunityRefusal | 'not-allowed' | undefined {
  if (!can(actor, 'post-opportunities')) return 'not-allowed';
  const made = tx.select().from(opportunities).where(eq(opportunities.id, asked.id)).get();
  if (made) {
    const same =
      made.postedById === actor.id &&
      (['title', 'kind', 'link', 'closingDate'] as const).every((key) => made[key] === asked[key]);
    return same ? undefined : 'changed';
  }
  const { timeZone } = settingsForWeek(tx);
  const today = dateIn(now, timeZone);
  if (!isOpportunityOpen(asked.closingDate, today)) return 'past';
  tx.insert(opportunities)
    .values({
      id: asked.id,
      title: asked.title,
      kind: asked.kind,
      link: asked.link,
      closingDate: asked.closingDate,
      postedById: actor.id,
      createdAt: now,
    })
    .run();
  return undefined;
}

/**
 * Saves or unsaves an opportunity for the asking member alone. Saving requires an existing open
 * opportunity; unsaving removes the member's bookmark if present. Returns false if the chapter
 * has no opportunity of that id (or when saving one whose closing date has passed).
 */
export function setOpportunitySaved(
  tx: Transaction,
  actor: Actor,
  opportunityId: string,
  saved: boolean,
  now: Date,
): boolean {
  const row = tx.select().from(opportunities).where(eq(opportunities.id, opportunityId)).get();
  if (!row) return false;
  if (saved) {
    const { timeZone } = settingsForWeek(tx);
    if (!isOpportunityOpen(row.closingDate, dateIn(now, timeZone))) return false;
    tx.insert(opportunitySaves)
      .values({ opportunityId, memberId: actor.id, createdAt: now })
      .onConflictDoNothing()
      .run();
    return true;
  }
  tx.delete(opportunitySaves)
    .where(
      and(
        eq(opportunitySaves.opportunityId, opportunityId),
        eq(opportunitySaves.memberId, actor.id),
      ),
    )
    .run();
  return true;
}
