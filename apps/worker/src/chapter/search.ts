import {
  can,
  isHeld,
  isOffBoard,
  searchKey,
  startingSettings,
  type SearchEvent,
  type SearchEventKind,
  type SearchPerson,
  type SearchPlaybook,
  type SearchResults,
  type SearchTask,
} from '@nucleate/shared';
import { searchLimits, searchMatchRank, searchTermsOf } from '@nucleate/shared/search';
import { and, eq, inArray, ne } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive, seen, seenColumns } from './members';
import {
  events,
  members,
  photos,
  playbooks,
  proposals,
  settings,
  tasks,
  teamMembers,
  teams,
} from './schema';

type Member = typeof members.$inferSelect;

interface Ranked<T> {
  rank: number;
  item: T;
}

function cap<T>(items: T[]): { items: T[]; more: boolean } {
  return {
    items: items.slice(0, searchLimits.perGroup),
    more: items.length > searchLimits.perGroup,
  };
}

function chapterTimeZone(tx: Transaction): string {
  return (
    tx.select({ timeZone: settings.timeZone }).from(settings).get()?.timeZone ??
    startingSettings.timeZone
  );
}

function searchTasks(
  tx: Transaction,
  actor: Member,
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
  const holderNames = new Map<string, string>();
  for (let from = 0; from < holderIds.length; from += 90) {
    const lot = tx
      .select({ id: members.id, name: members.name })
      .from(members)
      .where(inArray(members.id, holderIds.slice(from, from + 90)))
      .all();
    for (const row of lot) holderNames.set(row.id, row.name);
  }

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
  return cap(matched.map((entry) => entry.item));
}

function searchPlaybooks(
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
      item: {
        id: row.id,
        title: row.title,
        category: row.category,
        purpose: row.purpose,
      },
    });
  }

  matched.sort((a, b) => a.rank - b.rank || a.item.title.localeCompare(b.item.title, 'en'));
  return cap(matched.map((entry) => entry.item));
}

const eventKindPriority: Record<SearchEventKind, number> = {
  event: 0,
  draft: 1,
  proposal: 2,
  review: 3,
};

function searchEvents(
  tx: Transaction,
  actor: Member,
  normalized: string,
  terms: readonly string[],
  now: Date,
): { items: SearchEvent[]; more: boolean } {
  const canReview = can(actor, 'review-proposals');
  const eventRows = tx
    .select({
      id: events.id,
      ownerId: events.ownerId,
      title: events.title,
      description: events.description,
      location: events.location,
      audience: events.audience,
      startsAt: events.startsAt,
      endsAt: events.endsAt,
      publishedAt: events.publishedAt,
    })
    .from(events)
    .all();

  const visibleEventIds = new Set<string>();
  const matched: (Ranked<SearchEvent> & { startsAtMs: number; upcoming: boolean })[] = [];

  for (const row of eventRows) {
    const published = row.publishedAt !== null;
    if (!published && !canReview && row.ownerId !== actor.id) continue;
    visibleEventIds.add(row.id);
    const rank = searchMatchRank(normalized, terms, row.title, [
      row.description,
      row.location,
      row.audience,
    ]);
    if (rank === null) continue;
    matched.push({
      rank,
      startsAtMs: row.startsAt.getTime(),
      upcoming: row.endsAt > now,
      item: {
        id: row.id,
        title: row.title,
        kind: published ? 'event' : 'draft',
        startsAt: row.startsAt.toISOString(),
        endsAt: row.endsAt.toISOString(),
        roughDate: null,
        location: row.location,
        proposalStatus: null,
      },
    });
  }

  const proposalRows = tx
    .select({
      id: proposals.id,
      proposerId: proposals.proposerId,
      title: proposals.title,
      goal: proposals.goal,
      audience: proposals.audience,
      needs: proposals.needs,
      roughDate: proposals.roughDate,
      status: proposals.status,
    })
    .from(proposals)
    .all();

  for (const row of proposalRows) {
    const isOwn = row.proposerId === actor.id;
    const isReviewable =
      canReview &&
      (row.status === 'proposed' || row.status === 'question' || row.status === 'second');
    if (!isOwn && !isReviewable) continue;
    // Skip an approved proposal when the resulting event/draft is already visible to this member.
    if (row.status === 'approved' && visibleEventIds.has(`proposal-${row.id}`)) continue;
    const rank = searchMatchRank(normalized, terms, row.title, [row.goal, row.audience, row.needs]);
    if (rank === null) continue;
    matched.push({
      rank,
      startsAtMs: 0,
      upcoming: false,
      item: {
        id: row.id,
        title: row.title,
        kind: isOwn ? 'proposal' : 'review',
        startsAt: null,
        endsAt: null,
        roughDate: row.roughDate,
        location: '',
        proposalStatus: row.status,
      },
    });
  }

  matched.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const kindDiff = eventKindPriority[a.item.kind] - eventKindPriority[b.item.kind];
    if (kindDiff !== 0) return kindDiff;
    if (a.item.kind === 'event' && b.item.kind === 'event') {
      if (a.upcoming !== b.upcoming) return a.upcoming ? -1 : 1;
      return a.upcoming ? a.startsAtMs - b.startsAtMs : b.startsAtMs - a.startsAtMs;
    }
    return a.item.title.localeCompare(b.item.title, 'en');
  });
  return cap(matched.map((entry) => entry.item));
}

function searchPeople(
  tx: Transaction,
  actor: Member,
  normalized: string,
  terms: readonly string[],
  teamNames: Map<string, string>,
): { items: SearchPerson[]; more: boolean } {
  const isLead = can(actor, 'manage-members');
  const standing = isLead ? ne(members.status, 'removed') : isActive;
  const rows = tx
    .select(seenColumns)
    .from(members)
    .leftJoin(photos, eq(photos.memberId, members.id))
    .where(and(ne(members.name, ''), standing))
    .all();

  const memberships = tx
    .select({ memberId: teamMembers.memberId, teamId: teamMembers.teamId })
    .from(teamMembers)
    .all();
  const memberTeams = new Map<string, string[]>();
  for (const { memberId, teamId } of memberships) {
    const name = teamNames.get(teamId);
    if (!name) continue;
    const list = memberTeams.get(memberId);
    if (list) list.push(name);
    else memberTeams.set(memberId, [name]);
  }
  for (const list of memberTeams.values()) {
    list.sort((a, b) => a.localeCompare(b, 'en'));
  }

  const project = seen(isLead);
  const matched: Ranked<SearchPerson>[] = [];
  for (const row of rows) {
    // Project through `seen` before matching so private emails (showEmail=false) can never be
    // matched or exposed, and paused members keep null photos.
    const person = project(row);
    const activeTeams = person.status === 'paused' ? [] : (memberTeams.get(person.id) ?? []);
    const rank = searchMatchRank(normalized, terms, person.name, [
      person.line,
      person.work,
      person.role,
      ...person.skills,
      ...person.wants,
      ...activeTeams,
      person.email,
    ]);
    if (rank === null) continue;
    matched.push({
      rank,
      item: {
        id: person.id,
        name: person.name,
        role: person.role,
        ...(person.status !== undefined && { status: person.status }),
        photo: person.photo,
        line: person.line,
        skills: person.skills,
        teams: activeTeams,
      },
    });
  }

  matched.sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name, 'en'));
  return cap(matched.map((entry) => entry.item));
}

/**
 * Searches tasks, playbooks, events and people inside a single chapter store (story 4.5; N9).
 * Respects every existing role and privacy boundary and never reads private personal or lead-only
 * tables (1:1s, goals, focus sessions, partners, feedback, invitations, audit log, or private emails).
 */
export function searchChapter(
  tx: Transaction,
  actor: Member,
  rawQuery: string,
  now: Date,
): SearchResults {
  const trimmed = rawQuery.trim();
  const timeZone = chapterTimeZone(tx);
  const normalized = searchKey(trimmed);
  const terms = searchTermsOf(trimmed);

  if (terms.length === 0) {
    return {
      memberId: actor.id,
      timeZone,
      tasks: [],
      playbooks: [],
      events: [],
      people: [],
      more: { tasks: false, playbooks: false, events: false, people: false },
    };
  }

  const teamNames = new Map(
    tx
      .select({ id: teams.id, name: teams.name })
      .from(teams)
      .all()
      .map(({ id, name }) => [id, name]),
  );

  const taskResults = searchTasks(tx, actor, normalized, terms, teamNames);
  const playbookResults = searchPlaybooks(tx, normalized, terms);
  const eventResults = searchEvents(tx, actor, normalized, terms, now);
  const personResults = searchPeople(tx, actor, normalized, terms, teamNames);

  return {
    memberId: actor.id,
    timeZone,
    tasks: taskResults.items,
    playbooks: playbookResults.items,
    events: eventResults.items,
    people: personResults.items,
    more: {
      tasks: taskResults.more,
      playbooks: playbookResults.more,
      events: eventResults.more,
      people: personResults.more,
    },
  };
}
