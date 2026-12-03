import { can } from '@nucleate/shared';
import { budgetMaximum, type Crew, type CrewChange } from '@nucleate/shared/crew';
import { and, eq, gt, inArray, isNotNull } from 'drizzle-orm';
import { progressFor, publishWrap, recordAttendance } from './event-wrap';
import { clock } from '../clock';
import type { Transaction } from './chapter-store';
import { eventBudgetLines, eventRoles, eventTasks, events, members, tasks } from './schema';

type Event = typeof events.$inferSelect;
type Member = typeof members.$inferSelect;
const checklist = [
  {
    item: 'room',
    title: 'Prepare the room',
    why: 'Give the crew time to welcome everyone.',
    done: 'The room is set up and the equipment has been checked.',
  },
  {
    item: 'welcome',
    title: 'Welcome attendees',
    why: 'Help everyone find the right room.',
    done: 'A crew member has welcomed attendees at the door.',
  },
];

/** Only upcoming crew positions reopen when a member leaves active service. */
export function releaseFutureRoles(tx: Transaction, member: string, now: Date) {
  const future = tx.select({ id: events.id }).from(events).where(gt(events.startsAt, now));
  tx.update(eventRoles)
    .set({ holderId: null })
    .where(and(eq(eventRoles.holderId, member), inArray(eventRoles.eventId, future)))
    .run();
}

function linesFor(tx: Transaction, id: string) {
  const { name, planned, spent } = eventBudgetLines;
  return tx
    .select({ id: eventBudgetLines.id, name, planned, spent })
    .from(eventBudgetLines)
    .where(eq(eventBudgetLines.eventId, id))
    .all();
}
function view(tx: Transaction, event: Event, actor: Member, now: Date): Crew {
  const roles = tx
    .select({ id: eventRoles.id, name: eventRoles.name, holder: members.name })
    .from(eventRoles)
    .leftJoin(members, eq(members.id, eventRoles.holderId))
    .where(eq(eventRoles.eventId, event.id))
    .all();
  const linked = tx
    .select({ id: tasks.id, title: tasks.title })
    .from(eventTasks)
    .innerJoin(tasks, eq(eventTasks.taskId, tasks.id))
    .where(eq(eventTasks.eventId, event.id))
    .all();
  return {
    memberId: actor.id,
    title: event.title,
    roles,
    ...progressFor(tx, event, actor, now),
    tasks: linked,
    budget: can(actor, 'manage-event-crew', { owner: event.ownerId })
      ? {
          currency: event.budgetCurrency,
          approved: event.approvedBudgetMinor,
          lines: linesFor(tx, event.id),
        }
      : null,
  };
}
type Failure = 'missing' | 'forbidden' | 'taken' | 'changed' | 'maximum' | 'closed' | 'published';
function update(
  tx: Transaction,
  event: Event,
  actor: Member,
  change: CrewChange,
  now: Date,
): Failure | undefined {
  if (change.kind === 'attendance') return recordAttendance(tx, event, actor, change, now);
  if (change.kind !== 'claim' && !can(actor, 'manage-event-crew', { owner: event.ownerId }))
    return 'forbidden';
  const eventId = event.id;
  switch (change.kind) {
    case 'wrap':
      return publishWrap(tx, event, change, now);
    case 'role': {
      const row = tx.select().from(eventRoles).where(eq(eventRoles.id, change.id)).get();
      if (row) return row.eventId === eventId && row.name === change.name ? undefined : 'changed';
      if (now >= event.endsAt) return 'closed';
      tx.insert(eventRoles).values({ id: change.id, eventId, name: change.name }).run();
      return;
    }
    case 'claim': {
      const where = and(eq(eventRoles.eventId, eventId), eq(eventRoles.id, change.id));
      const row = tx.select().from(eventRoles).where(where).get();
      if (!row) return 'missing';
      if (row.holderId === actor.id) return;
      if (now >= event.endsAt) return 'closed';
      if (row.holderId && row.holderId !== actor.id) return 'taken';
      tx.update(eventRoles).set({ holderId: actor.id }).where(where).run();
      return;
    }
    case 'checklist': {
      const existing = new Set(
        tx
          .select({ item: eventTasks.item })
          .from(eventTasks)
          .where(eq(eventTasks.eventId, eventId))
          .all()
          .map((row) => row.item),
      );
      for (const { item, ...words } of checklist) {
        if (existing.has(item)) continue;
        const taskId = crypto.randomUUID();
        tx.insert(tasks)
          .values({
            ...words,
            id: taskId,
            state: 'open',
            size: 'small',
            createdAt: now,
            publishedAt: now,
            publishedBy: actor.id,
          })
          .run();
        tx.insert(eventTasks).values({ eventId, item, taskId }).run();
      }
      return;
    }
    case 'line': {
      if (event.budgetCurrency !== change.currency) return 'changed';
      const { id, name, planned, spent, before } = change;
      const row = tx.select().from(eventBudgetLines).where(eq(eventBudgetLines.id, id)).get();
      if (row && row.eventId !== eventId) return 'changed';
      if (row?.name === name && row.planned === planned && row.spent === spent) return;
      if (row || before) {
        if (
          !row ||
          before?.id !== id ||
          before.name !== row.name ||
          before.planned !== row.planned ||
          before.spent !== row.spent
        )
          return 'changed';
      }
      const others = linesFor(tx, eventId).filter((line) => line.id !== id);
      if (
        others.reduce((sum, line) => sum + line.planned, planned) > budgetMaximum ||
        others.reduce((sum, line) => sum + line.spent, spent) > budgetMaximum
      )
        return 'maximum';
      if (row)
        tx.update(eventBudgetLines)
          .set({ name, planned, spent })
          .where(eq(eventBudgetLines.id, id))
          .run();
      else tx.insert(eventBudgetLines).values({ id, eventId, name, planned, spent }).run();
      return;
    }
  }
}

export function eventCrew(
  tx: Transaction,
  actor: Member,
  id: string,
  change?: CrewChange,
): Crew | Failure {
  const event = tx
    .select()
    .from(events)
    .where(and(eq(events.id, id), isNotNull(events.publishedAt)))
    .get();
  if (!event) return 'missing';
  const now = clock.now();
  const failure = change && update(tx, event, actor, change, now);
  return failure ?? view(tx, event, actor, now);
}
