import {
  can,
  startingSettings,
  type CreateDraft,
  type Decision,
  type EditDraft,
  type Role,
} from '@nucleate/shared';
import { and, asc, eq, inArray, isNull } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { proposalFor } from './proposals';
import { events, members, proposalComments, proposals, publications, settings } from './schema';
import { enqueueSlackUpdate } from './slack';

interface Actor {
  id: string;
  role: Role;
  name?: string;
}
export type Desk = 'proposal-reviews' | 'event-drafts';
const isLead = (actor: Actor) => can(actor, 'review-proposals');

export function planningList(tx: Transaction, actor: Actor, desk: Desk) {
  if (desk === 'proposal-reviews') {
    if (!isLead(actor)) return;
    const items = tx
      .select({ id: proposals.id, title: proposals.title })
      .from(proposals)
      .where(inArray(proposals.status, ['proposed', 'question', 'second']))
      .orderBy(proposals.createdAt, proposals.id)
      .all();
    return { memberId: actor.id, items };
  }
  const owner = isLead(actor) ? undefined : eq(events.ownerId, actor.id);
  const items = tx
    .select({ id: events.id, title: events.title })
    .from(events)
    .where(and(isNull(events.publishedAt), owner))
    .orderBy(asc(events.title), events.id)
    .all();
  return { memberId: actor.id, items };
}

export function reviewFor(tx: Transaction, actor: Actor, id: string) {
  if (!isLead(actor)) return;
  const row = tx.select().from(proposals).where(eq(proposals.id, id)).get();
  const proposal = row && proposalFor(tx, row.proposerId, id);
  if (!row || !proposal) return;
  const proposer = tx
    .select({ name: members.name })
    .from(members)
    .where(eq(members.id, row.proposerId))
    .get();
  return {
    ...proposal,
    proposer: proposer?.name ?? '',
    doubleApproval: row.status === 'second' || requiresTwo(tx, row),
    memberId: actor.id,
    version: row.version,
    firstLeadId: row.firstLeadId,
    lastDecision:
      row.lastDecision && (JSON.parse(row.lastDecision) as Decision).expectedMember === actor.id
        ? row.lastDecision
        : null,
  };
}

function budgetSettings(tx: Transaction) {
  return (
    tx
      .select({ currency: settings.currency, budgetLimitMinor: settings.budgetLimitMinor })
      .from(settings)
      .get() ?? startingSettings
  );
}

function requiresTwo(tx: Transaction, row: { budgetMinor: number; currency: string }) {
  const budget = budgetSettings(tx);
  return (
    row.budgetMinor > 0 &&
    (budget.currency !== row.currency || row.budgetMinor > (budget.budgetLimitMinor ?? 0))
  );
}

function schedule(day: string) {
  const startsAt = new Date(day + 'T12:00:00Z');
  return { startsAt, endsAt: new Date(startsAt.getTime() + 3600000), capacity: 0, location: '' };
}

export function decide(tx: Transaction, actor: Actor, id: string, decision: Decision, now: Date) {
  if (actor.id !== decision.expectedMember) return 'member-changed';
  if (!isLead(actor)) return;
  const row = tx.select().from(proposals).where(eq(proposals.id, id)).get();
  if (!row) return;
  // The parsed request has a canonical field order. An interrupted write and its exact retry
  // produce one comment, approval or draft. A different stale decision must be reviewed again.
  const signature = JSON.stringify(decision);
  if (signature === row.lastDecision) return 'saved';
  if (decision.action === 'question' && decision.commentId) {
    const existing = tx
      .select()
      .from(proposalComments)
      .where(eq(proposalComments.id, decision.commentId))
      .get();
    if (existing)
      return existing.authorId === actor.id &&
        existing.proposalId === id &&
        existing.body === decision.message
        ? 'saved'
        : 'conflict';
  }
  if (decision.base !== row.version || row.status === 'approved' || row.status === 'declined')
    return 'conflict';
  let status: typeof proposals.$inferSelect.status;
  let firstLeadId = row.firstLeadId;
  if (decision.action === 'approve') {
    if (firstLeadId === actor.id) return 'conflict';
    status = !firstLeadId && requiresTwo(tx, row) ? 'second' : 'approved';
    firstLeadId ??= actor.id;
    if (status === 'approved')
      tx.insert(events)
        .values({
          id: 'proposal-' + row.id,
          ownerId: row.proposerId,
          title: row.title,
          description: row.goal,
          audience: row.audience,
          ...schedule(row.roughDate),
          approvedBudgetMinor: row.budgetMinor,
          budgetCurrency: row.currency,
        })
        .run();
  } else {
    status = decision.action === 'decline' ? 'declined' : firstLeadId ? 'second' : 'question';
    tx.insert(proposalComments)
      .values({
        id:
          (decision.action === 'question' ? decision.commentId : undefined) ?? crypto.randomUUID(),
        proposalId: id,
        authorId: actor.id,
        createdAt: now,
        body: decision.message,
      })
      .run();
  }
  tx.update(proposals)
    .set({ status, firstLeadId, version: row.version + 1, lastDecision: signature })
    .where(eq(proposals.id, id))
    .run();
  return 'saved';
}

export function draftFor(tx: Transaction, actor: Actor, id: string) {
  const row = tx
    .select({ event: events, owner: members.name })
    .from(events)
    .innerJoin(members, eq(events.ownerId, members.id))
    .where(eq(events.id, id))
    .get();
  if (!row || !can(actor, 'edit-event-drafts', { owner: row.event.ownerId })) return;
  const { startsAt, endsAt, publishedAt } = row.event;
  return {
    id: row.event.id,
    ownerId: row.event.ownerId,
    title: row.event.title,
    description: row.event.description,
    location: row.event.location,
    audience: row.event.audience,
    capacity: row.event.capacity,
    version: row.event.version,
    approvedBudgetMinor: row.event.approvedBudgetMinor,
    budgetCurrency: row.event.budgetCurrency,
    memberId: actor.id,
    owner: row.owner,
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    publishedAt: publishedAt?.toISOString() ?? null,
  };
}

export function createDraft(tx: Transaction, actor: Actor, input: CreateDraft, now: Date) {
  if (actor.id !== input.expectedMember) return 'member-changed';
  if (!isLead(actor)) return;
  const id = 'draft-' + input.id;
  const existing = tx.select().from(events).where(eq(events.id, id)).get();
  if (existing)
    return existing.ownerId === actor.id &&
      (existing.creationTitle ?? existing.title) === input.title
      ? 'saved'
      : 'conflict';
  tx.insert(events)
    .values({
      id,
      title: input.title,
      creationTitle: input.title,
      ownerId: actor.id,
      audience: '',
      description: '',
      ...schedule(now.toISOString().slice(0, 10)),
      budgetCurrency: budgetSettings(tx).currency,
    })
    .run();
  return 'saved';
}

export function editDraft(tx: Transaction, actor: Actor, id: string, input: EditDraft, now: Date) {
  if (actor.id !== input.expectedMember) return 'member-changed';
  const draft = draftFor(tx, actor, id);
  if (!draft) return;
  const { base, publish, expectedMember: by, ...fields } = input;
  if (draft.version !== base || draft.publishedAt) {
    const same = Object.entries(fields).every(
      ([key, value]) => draft[key as keyof typeof fields] === value,
    );
    return draft.version === base + 1 && Boolean(draft.publishedAt) === publish && same
      ? 'saved'
      : 'conflict';
  }
  tx.update(events)
    .set({
      ...fields,
      startsAt: new Date(fields.startsAt),
      endsAt: new Date(fields.endsAt),
      version: base + 1,
      publishedAt: publish ? now : null,
    })
    .where(eq(events.id, id))
    .run();
  if (publish) {
    // Older chapter drafts may already own the corresponding unpublished feed row.
    const news = {
      kind: 'event' as const,
      memberId: by,
      title: fields.title,
      body: fields.description,
      publishedAt: now,
    };
    tx.insert(publications)
      .values({ id, ...news })
      .onConflictDoUpdate({ target: publications.id, set: news })
      .run();
    enqueueSlackUpdate(
      tx,
      'eventPublished',
      `New chapter event: “${fields.title}” (${(actor.name ?? '').trim() || 'A chapter lead'}).`,
      now,
    );
  }
  return 'saved';
}
