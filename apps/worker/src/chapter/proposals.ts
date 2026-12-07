import { currencyWithoutHome, type NewProposal, type Proposal } from '@nucleate/shared';
import { and, desc, eq } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { events, members, proposalComments, proposals, settings } from './schema';

function currencyOf(tx: Transaction) {
  return (
    tx.select({ currency: settings.currency }).from(settings).get()?.currency ?? currencyWithoutHome
  );
}

export function proposalsFor(tx: Transaction, proposerId: string) {
  const { id, title, status, createdAt } = proposals;
  const rows = tx
    .select({ id, title, status })
    .from(proposals)
    .where(eq(proposals.proposerId, proposerId))
    .orderBy(desc(createdAt), id)
    .all();
  return { memberId: proposerId, currency: currencyOf(tx), proposals: rows };
}

export function proposalFor(tx: Transaction, proposerId: string, id: string): Proposal | undefined {
  const row = tx
    .select()
    .from(proposals)
    .where(and(eq(proposals.id, id), eq(proposals.proposerId, proposerId)))
    .get();
  if (!row) return undefined;
  const comments = tx
    .select({
      id: proposalComments.id,
      author: members.name,
      at: proposalComments.createdAt,
      body: proposalComments.body,
    })
    .from(proposalComments)
    .innerJoin(members, eq(proposalComments.authorId, members.id))
    .where(eq(proposalComments.proposalId, id))
    .orderBy(proposalComments.createdAt, proposalComments.id)
    .all();
  const { title, goal, audience, roughDate, needs, budgetMinor, currency, status } = row;
  return {
    memberId: proposerId,
    ...(status === 'approved' &&
      tx
        .select({ eventId: events.id })
        .from(events)
        .where(eq(events.id, 'proposal-' + id))
        .get()),
    id,
    title,
    goal,
    audience,
    roughDate,
    needs,
    budgetMinor,
    currency,
    status,
    comments: comments.map((c) => ({ ...c, at: c.at.toISOString() })),
  };
}

export function submitProposal(tx: Transaction, proposerId: string, input: NewProposal, now: Date) {
  const { id, expectedMember, ...fields } = input;
  if (expectedMember !== proposerId) return 'member-changed';
  const existing = tx.select().from(proposals).where(eq(proposals.id, id)).get();
  if (existing) {
    if (existing.proposerId !== proposerId) return 'missing';
    // An interrupted response can be replayed even after a lead has reviewed the proposal.
    return (Object.keys(fields) as (keyof typeof fields)[]).every((k) => fields[k] === existing[k])
      ? 'saved'
      : 'conflict';
  }
  if (fields.currency !== currencyOf(tx)) return 'currency-changed';
  tx.insert(proposals)
    .values({ id, proposerId, ...fields, createdAt: now })
    .run();
  return 'saved';
}
