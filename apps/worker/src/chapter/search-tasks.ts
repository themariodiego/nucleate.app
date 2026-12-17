import { can, isHeld, isOffBoard, type SearchPlaybook, type SearchTask } from '@nucleate/shared';
import { searchLimits, searchMatchRank } from '@nucleate/shared/search';
import { inArray } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { members, playbooks, tasks } from './schema';

export type SearchActor = typeof members.$inferSelect;

export interface Ranked<T> {
  rank: number;
  item: T;
}

/** Caps a ranked result list to `searchLimits.perGroup` and reports whether more matched. */
export function capGroup<T>(items: T[]): { items: T[]; more: boolean } {
  return {
    items: items.slice(0, searchLimits.perGroup),
    more: items.length > searchLimits.perGroup,
  };
}

function loadHolderNames(tx: Transaction, holderIds: readonly string[]): Map<string, string> {
  const names = new Map<string, string>();
  for (let from = 0; from < holderIds.length; from += 90) {
    const lot = tx
      .select({ id: members.id, name: members.name })
      .from(members)
      .where(inArray(members.id, holderIds.slice(from, from + 90)))
      .all();
    for (const row of lot) names.set(row.id, row.name);
  }
  return names;
}

/** Searches tasks visible to the actor inside this chapter, respecting publish-tasks and own suggestions. */
export function searchTasks(
  tx: Transaction,
  actor: SearchActor,
  normalized: string,
  terms: readonly string[],
  teamNames: Map<string, string>,
): { items: SearchTask[]; more: boolean } {
  const mayPublish = can(actor, 'publish-tasks');
  const rows = tx
    .select({
      id: tasks.id,
      title: tasks.title,
      why: tasks.why,
      done: tasks.done,
      teamId: tasks.teamId,
      size: tasks.size,
      due: tasks.due,
      state: tasks.state,
      suggestedBy: tasks.suggestedBy,
      holderId: tasks.holderId,
    })
    .from(tasks)
    .all();

  const visible = rows.filter(
    (row) => !isOffBoard(row.state) || mayPublish || row.suggestedBy === actor.id,
  );
  const holderIds = [
    ...new Set(
      visible
        .filter((row) => !isOffBoard(row.state) && (isHeld(row.state) || row.state === 'done'))
        .map((row) => row.holderId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const holderNames = loadHolderNames(tx, holderIds);

  const matched: (Ranked<SearchTask> & { offBoard: number })[] = [];
  for (const row of visible) {
    const team = row.teamId ? (teamNames.get(row.teamId) ?? null) : null;
    const showsHolder = !isOffBoard(row.state) && (isHeld(row.state) || row.state === 'done');
    const holder = showsHolder && row.holderId ? (holderNames.get(row.holderId) ?? null) : null;
    const rank = searchMatchRank(normalized, terms, row.title, [
      row.why,
      row.done,
      team,
      holder,
      row.state,
    ]);
    if (rank === null) continue;
    matched.push({
      rank,
      offBoard: isOffBoard(row.state) ? 1 : 0,
      item: {
        id: row.id,
        title: row.title,
        state: row.state,
        size: row.size,
        team,
        due: row.due,
        holder,
      },
    });
  }

  matched.sort(
    (a, b) =>
      a.rank - b.rank || a.offBoard - b.offBoard || a.item.title.localeCompare(b.item.title, 'en'),
  );
  return capGroup(matched.map((entry) => entry.item));
}

/** Searches published chapter playbooks (never private playbook suggestions). */
export function searchPlaybooks(
  tx: Transaction,
  normalized: string,
  terms: readonly string[],
): { items: SearchPlaybook[]; more: boolean } {
  const rows = tx
    .select({
      id: playbooks.id,
      title: playbooks.title,
      category: playbooks.category,
      purpose: playbooks.purpose,
      body: playbooks.body,
    })
    .from(playbooks)
    .all();

  const matched: Ranked<SearchPlaybook>[] = [];
  for (const row of rows) {
    const rank = searchMatchRank(normalized, terms, row.title, [
      row.category,
      row.purpose,
      row.body,
    ]);
    if (rank === null) continue;
    matched.push({
      rank,
      item: { id: row.id, title: row.title, category: row.category, purpose: row.purpose },
    });
  }

  matched.sort((a, b) => a.rank - b.rank || a.item.title.localeCompare(b.item.title, 'en'));
  return capGroup(matched.map((entry) => entry.item));
}
