import { can, type SearchEvent, type SearchEventKind, type SearchPerson } from '@nucleate/shared';
import { searchMatchRank } from '@nucleate/shared/search';
import { and, eq, ne } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive, seen, seenColumns } from './members';
import { events, members, photos, proposals, teamMembers } from './schema';
import { capGroup, type Ranked, type SearchActor } from './search-tasks';

const eventKindPriority: Record<SearchEventKind, number> = {
  event: 0,
  draft: 1,
  proposal: 2,
  review: 3,
};

interface RankedEvent extends Ranked<SearchEvent> {
  startsAtMs: number;
}

function matchScheduledEvents(
  tx: Transaction,
  actor: SearchActor,
  normalized: string,
  terms: readonly string[],
  now: Date,
): { matched: RankedEvent[]; visibleEventIds: Set<string> } {
  const rows = tx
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
  const matched: RankedEvent[] = [];
  for (const row of rows) {
    const published = row.publishedAt !== null;
    if (!published && !can(actor, 'edit-event-drafts', { owner: row.ownerId })) continue;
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
      item: {
        id: row.id,
        title: row.title,
        kind: published ? 'event' : 'draft',
        startsAt: row.startsAt.toISOString(),
        endsAt: row.endsAt.toISOString(),
        upcoming: row.endsAt > now,
        roughDate: null,
        location: row.location,
      },
    });
  }
  return { matched, visibleEventIds };
}

function matchEventProposals(
  tx: Transaction,
  actor: SearchActor,
  normalized: string,
  terms: readonly string[],
  visibleEventIds: ReadonlySet<string>,
): RankedEvent[] {
  const canReview = can(actor, 'review-proposals');
  const rows = tx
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

  const matched: RankedEvent[] = [];
  for (const row of rows) {
    const isOwn = row.proposerId === actor.id;
    const isReviewable =
      canReview &&
      (row.status === 'proposed' || row.status === 'question' || row.status === 'second');
    if (!isOwn && !isReviewable) continue;
    if (row.status === 'approved' && visibleEventIds.has(`proposal-${row.id}`)) continue;
    const rank = searchMatchRank(normalized, terms, row.title, [row.goal, row.audience, row.needs]);
    if (rank === null) continue;
    matched.push({
      rank,
      startsAtMs: 0,
      item: {
        id: row.id,
        title: row.title,
        kind: isOwn ? 'proposal' : 'review',
        startsAt: null,
        endsAt: null,
        upcoming: false,
        roughDate: row.roughDate,
        location: '',
      },
    });
  }
  return matched;
}

/** Searches published events, editable drafts and visible proposals inside this chapter. */
export function searchEvents(
  tx: Transaction,
  actor: SearchActor,
  normalized: string,
  terms: readonly string[],
  now: Date,
): { items: SearchEvent[]; more: boolean } {
  const { matched: scheduled, visibleEventIds } = matchScheduledEvents(
    tx,
    actor,
    normalized,
    terms,
    now,
  );
  const matched = [
    ...scheduled,
    ...matchEventProposals(tx, actor, normalized, terms, visibleEventIds),
  ];

  matched.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    const kindDiff = eventKindPriority[a.item.kind] - eventKindPriority[b.item.kind];
    if (kindDiff !== 0) return kindDiff;
    if (a.item.kind === 'event' && b.item.kind === 'event') {
      if (a.item.upcoming !== b.item.upcoming) return a.item.upcoming ? -1 : 1;
      return a.item.upcoming ? a.startsAtMs - b.startsAtMs : b.startsAtMs - a.startsAtMs;
    }
    return a.item.title.localeCompare(b.item.title, 'en');
  });
  return capGroup(matched.map((entry) => entry.item));
}

function loadMemberTeams(tx: Transaction, teamNames: Map<string, string>): Map<string, string[]> {
  const memberships = tx
    .select({ memberId: teamMembers.memberId, teamId: teamMembers.teamId })
    .from(teamMembers)
    .all();
  const byMember = new Map<string, string[]>();
  for (const { memberId, teamId } of memberships) {
    const name = teamNames.get(teamId);
    if (!name) continue;
    const list = byMember.get(memberId);
    if (list) list.push(name);
    else byMember.set(memberId, [name]);
  }
  for (const list of byMember.values()) list.sort((a, b) => a.localeCompare(b, 'en'));
  return byMember;
}

/** Searches active named chapter members (and paused members for leads) without leaking private emails. */
export function searchPeople(
  tx: Transaction,
  actor: SearchActor,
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

  const memberTeams = loadMemberTeams(tx, teamNames);
  const project = seen(isLead);
  const matched: Ranked<SearchPerson>[] = [];
  for (const row of rows) {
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
  return capGroup(matched.map((entry) => entry.item));
}
