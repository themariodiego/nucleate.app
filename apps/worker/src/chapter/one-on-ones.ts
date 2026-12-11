import { can, type Role, type ShownMember } from '@nucleate/shared';
import {
  agendaPreviewOf,
  type NewOneOnOne,
  type OneOnOneChange,
  type OneOnOneDetail,
  type OneOnOneList,
  type OneOnOneRefusal,
} from '@nucleate/shared/one-on-ones';
import { and, asc, desc, eq, inArray, ne, or } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive, shownMembers } from './members';
import { members, oneOnOneActionItems, oneOnOnes, tasks } from './schema';
import { settingsForWeek } from './settings';

// 1:1s (story 9.3): private to the two participants (one lead and one member) alone. Nobody else
// in the chapter, other leads included, can list, open, read or edit a 1:1.

export type MemberRow = typeof members.$inferSelect;
export type OneOnOneRow = typeof oneOnOnes.$inferSelect;

const fallback = (id: string): ShownMember => ({ id, name: '', photo: null });

const mayOpen = (
  actor: { id: string; role: Role },
  row: Pick<OneOnOneRow, 'leadId' | 'memberId'>,
) => can(actor, 'open-one-on-one', { participants: [row.leadId, row.memberId] });

export function ownOneOnOne(tx: Transaction, actor: { id: string; role: Role }, id: string) {
  const row = tx.select().from(oneOnOnes).where(eq(oneOnOnes.id, id)).get();
  return row && mayOpen(actor, row) ? row : undefined;
}

function partnersFor(tx: Transaction, actor: MemberRow): ShownMember[] {
  const base = and(isActive, ne(members.id, actor.id), ne(members.name, ''));
  const eligible = actor.role === 'lead' ? base : and(base, eq(members.role, 'lead'));
  const rows = tx
    .select({ id: members.id })
    .from(members)
    .where(eligible)
    .orderBy(asc(members.name), asc(members.id))
    .all();
  const named = shownMembers(
    tx,
    rows.map(({ id }) => id),
  );
  return rows.map(({ id }) => named.get(id) ?? fallback(id));
}

export function oneOnOnesFor(tx: Transaction, actor: MemberRow): OneOnOneList {
  const rows = tx
    .select()
    .from(oneOnOnes)
    .where(or(eq(oneOnOnes.leadId, actor.id), eq(oneOnOnes.memberId, actor.id)))
    .orderBy(desc(oneOnOnes.date), desc(oneOnOnes.createdAt), asc(oneOnOnes.id))
    .all();
  const counts = new Map<string, number>();
  if (rows.length > 0) {
    const items = tx
      .select({ oneOnOneId: oneOnOneActionItems.oneOnOneId })
      .from(oneOnOneActionItems)
      .where(
        inArray(
          oneOnOneActionItems.oneOnOneId,
          rows.map(({ id }) => id),
        ),
      )
      .all();
    for (const { oneOnOneId } of items) counts.set(oneOnOneId, (counts.get(oneOnOneId) ?? 0) + 1);
  }
  const named = shownMembers(
    tx,
    rows.flatMap(({ leadId, memberId }) => [leadId, memberId]),
  );
  return {
    memberId: actor.id,
    timeZone: settingsForWeek(tx).timeZone,
    oneOnOnes: rows.map((row) => ({
      id: row.id,
      date: row.date,
      lead: named.get(row.leadId) ?? fallback(row.leadId),
      member: named.get(row.memberId) ?? fallback(row.memberId),
      agendaPreview: agendaPreviewOf(row.agenda),
      actionItemCount: counts.get(row.id) ?? 0,
      updatedAt: row.updatedAt.toISOString(),
    })),
    partners: partnersFor(tx, actor),
  };
}

export function oneOnOneDetailFor(
  tx: Transaction,
  actor: MemberRow,
  id: string,
): OneOnOneDetail | undefined {
  const row = ownOneOnOne(tx, actor, id);
  if (!row) return undefined;
  const named = shownMembers(tx, [row.leadId, row.memberId]);
  const items = tx
    .select({
      item: oneOnOneActionItems,
      taskId: tasks.id,
      taskTitle: tasks.title,
      taskState: tasks.state,
    })
    .from(oneOnOneActionItems)
    .leftJoin(tasks, eq(tasks.id, oneOnOneActionItems.taskId))
    .where(eq(oneOnOneActionItems.oneOnOneId, row.id))
    .orderBy(asc(oneOnOneActionItems.createdAt), asc(oneOnOneActionItems.id))
    .all();
  return {
    memberId: actor.id,
    timeZone: settingsForWeek(tx).timeZone,
    oneOnOne: {
      id: row.id,
      date: row.date,
      lead: named.get(row.leadId) ?? fallback(row.leadId),
      member: named.get(row.memberId) ?? fallback(row.memberId),
      agenda: row.agenda,
      notes: row.notes,
      actionItems: items.map(({ item, taskId, taskTitle, taskState }) => ({
        id: item.id,
        text: item.text,
        createdAt: item.createdAt.toISOString(),
        task:
          taskId && taskTitle !== null && taskState !== null
            ? { id: taskId, title: taskTitle, state: taskState }
            : null,
      })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    },
  };
}

export function planOneOnOne(
  tx: Transaction,
  actor: MemberRow,
  asked: NewOneOnOne,
  now: Date,
): OneOnOneDetail | { refused: OneOnOneRefusal } {
  const existing = tx.select().from(oneOnOnes).where(eq(oneOnOnes.id, asked.id)).get();
  if (existing) {
    if (!mayOpen(actor, existing)) return { refused: 'changed' };
    const samePartner =
      (existing.leadId === actor.id && existing.memberId === asked.partnerId) ||
      (existing.memberId === actor.id && existing.leadId === asked.partnerId);
    if (samePartner && existing.date === asked.date && existing.agenda === asked.agenda) {
      return oneOnOneDetailFor(tx, actor, existing.id) ?? { refused: 'changed' };
    }
    return { refused: 'changed' };
  }
  if (asked.partnerId === actor.id) return { refused: 'samePerson' };
  const partner = tx
    .select()
    .from(members)
    .where(and(eq(members.id, asked.partnerId), isActive))
    .get();
  if (!partner?.name) return { refused: 'noPartner' };
  const pair =
    actor.role === 'lead'
      ? { leadId: actor.id, memberId: partner.id }
      : partner.role === 'lead'
        ? { leadId: partner.id, memberId: actor.id }
        : null;
  if (!pair) return { refused: 'notLead' };
  tx.insert(oneOnOnes)
    .values({
      id: asked.id,
      ...pair,
      date: asked.date,
      agenda: asked.agenda,
      notes: '',
      createdAt: now,
      updatedAt: now,
    })
    .run();
  return oneOnOneDetailFor(tx, actor, asked.id) ?? { refused: 'changed' };
}

export function updateOneOnOne(
  tx: Transaction,
  actor: MemberRow,
  id: string,
  change: OneOnOneChange,
  now: Date,
): OneOnOneDetail | undefined {
  const row = ownOneOnOne(tx, actor, id);
  if (!row) return undefined;
  tx.update(oneOnOnes)
    .set({
      ...(change.date !== undefined && { date: change.date }),
      ...(change.agenda !== undefined && { agenda: change.agenda }),
      ...(change.notes !== undefined && { notes: change.notes }),
      updatedAt: now,
    })
    .where(eq(oneOnOnes.id, row.id))
    .run();
  return oneOnOneDetailFor(tx, actor, row.id);
}

export function removeOneOnOnesOfMember(tx: Transaction, memberId: string): void {
  const ids = tx
    .select({ id: oneOnOnes.id })
    .from(oneOnOnes)
    .where(or(eq(oneOnOnes.leadId, memberId), eq(oneOnOnes.memberId, memberId)))
    .all()
    .map(({ id }) => id);
  if (ids.length === 0) return;
  tx.delete(oneOnOneActionItems).where(inArray(oneOnOneActionItems.oneOnOneId, ids)).run();
  tx.delete(oneOnOnes).where(inArray(oneOnOnes.id, ids)).run();
}
