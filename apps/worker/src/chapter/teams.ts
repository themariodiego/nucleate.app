import {
  can,
  teamNameKey,
  type NewTeam,
  type Team,
  type TeamRefused,
  type Teams,
} from '@nucleate/shared';
import { and, eq, ne } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { stepDone } from './onboarding';
import { isActive } from './members';
import { joinRequests, members, photos, teamMembers, teams } from './schema';

type Member = typeof members.$inferSelect;

/** A change to a chapter's teams, as a route asks for it: each kind is one thing a person does. */
export type TeamChange =
  | { kind: 'start'; team: NewTeam }
  | { kind: 'add'; team: string; members: string[] }
  | { kind: 'remove'; team: string; member: string }
  | { kind: 'coordinator'; team: string; member: string }
  | { kind: 'ask'; team: string }
  | { kind: 'answer'; team: string; member: string; accept: boolean };

/** What a change answers: the teams as they are now, why it was not made, or nothing for a member who may not. */
export type TeamAnswer = Teams | TeamRefused | undefined;

const byName = <Named extends { name: string }>(one: Named, other: Named) =>
  one.name.localeCompare(other.name, 'en');

/**
 * Who a team can show, as the members of the chapter see each other: everybody who has said their
 * name, by name and photo only, never a whole row. Every team, its coordinator and who asks to
 * join is read through here, so that a member who is not to be shown is on no team's list: one
 * who has not said their name, and one who is paused or removed (story 2.5).
 */
const shownOnTeams = and(ne(members.name, ''), isActive);
function peopleShown(tx: Transaction) {
  const { id, name } = members;
  const rows = tx
    .select({ id, name, photo: photos.id })
    .from(members)
    .leftJoin(photos, eq(photos.memberId, members.id))
    .where(shownOnTeams)
    .all();
  return rows.sort(byName);
}

/**
 * Who coordinates a team as it is shown: its coordinator while they are on it and shown, or nobody.
 * The one reading of it, for what the teams say and for who may answer a team's requests.
 */
const coordinatorAsShown = (coordinatorId: string | null, isOnIt: (member: string) => boolean) =>
  coordinatorId && isOnIt(coordinatorId) ? coordinatorId : null;

const pair = (table: typeof teamMembers | typeof joinRequests, team: string, member: string) =>
  and(eq(table.teamId, team), eq(table.memberId, member));

/**
 * The chapter's teams by name, for one of its members: each with what it is for, its team
 * coordinator and its members by name, where the member stands with it, and, for a member who may
 * answer them, who asks to join. The people are those the teams name and the member themselves,
 * and for a member who may add people to a team, everybody shown.
 */
export function teamsFor(tx: Transaction, actor: Member): Teams {
  const people = peopleShown(tx);
  const inOrder = (ids: string[]) =>
    people.filter(({ id }) => ids.includes(id)).map(({ id }) => id);
  const [onTeams, requests] = [
    tx.select().from(teamMembers).all(),
    tx.select().from(joinRequests).orderBy(joinRequests.createdAt).all(),
  ];
  const answer = tx
    .select()
    .from(teams)
    .all()
    .sort(byName)
    .map(({ id, name, purpose, coordinatorId }): Team => {
      const of = (rows: { teamId: string; memberId: string }[]) =>
        rows.filter(({ teamId }) => teamId === id).map(({ memberId }) => memberId);
      const onIt = inOrder(of(onTeams));
      const coordinator = coordinatorAsShown(coordinatorId, (member) => onIt.includes(member));
      const own = requests.find(({ teamId, memberId }) => teamId === id && memberId === actor.id);
      const team = { id, name, purpose, coordinator, members: onIt, request: own?.status ?? null };
      if (!can(actor, 'answer-join-requests', { coordinator })) return team;
      const asked = of(requests.filter(({ status }) => status === 'asked'));
      const shown = new Set(people.map((person) => person.id));
      return { ...team, asking: asked.filter((member) => shown.has(member)) };
    });
  const named = new Set([
    actor.id,
    ...answer.flatMap((team) => [...team.members, ...(team.asking ?? [])]),
  ]);
  const mayAdd = can(actor, 'manage-teams');
  return {
    mayManage: mayAdd,
    people: people.filter(({ id }) => mayAdd || named.has(id)),
    teams: answer,
  };
}

/** What every change to one team is handed: the team, who asks, and who can be shown. */
interface OnTeam {
  tx: Transaction;
  actor: Member;
  team: typeof teams.$inferSelect;
  shown: Set<string>;
  now: Date;
}
type ChangeOf<Kind> = Extract<TeamChange, { kind: Kind }>;
/** Nothing for a member who may not, a refusal, or `made`: the teams are answered as they are now. */
type Made = TeamRefused | undefined | 'made';

const isOnIt = ({ tx, team, shown }: OnTeam, member: string) =>
  shown.has(member) &&
  tx
    .select()
    .from(teamMembers)
    .where(pair(teamMembers, team.id, member))
    .get();
const setCoordinator = ({ tx, team, now }: OnTeam, coordinatorId: string | null) =>
  tx.update(teams).set({ coordinatorId, updatedAt: now }).where(eq(teams.id, team.id)).run();

/** Each change to one team, as a person makes it. */
const changes: {
  [Kind in Exclude<TeamChange['kind'], 'start'>]: (on: OnTeam, change: ChangeOf<Kind>) => Made;
} = {
  // A lead adds members of the chapter. Whoever asked to join is answered by it.
  add: (on, { members: added }) => {
    if (!can(on.actor, 'manage-teams')) return undefined;
    if (!added.every((member) => on.shown.has(member))) return { refused: 'notMember' };
    for (const memberId of added) {
      const row = { teamId: on.team.id, memberId, createdAt: on.now };
      on.tx.insert(teamMembers).values(row).onConflictDoNothing().run();
      stepDone(on.tx, memberId, 'team', on.now);
      on.tx
        .delete(joinRequests)
        .where(pair(joinRequests, on.team.id, memberId))
        .run();
    }
    return 'made';
  },
  // Leaving is a member's own: anybody else is removed by a lead. A team coordinator who leaves the
  // team coordinates it no longer.
  remove: (on, { member }) => {
    if (member !== on.actor.id && !can(on.actor, 'manage-teams')) return undefined;
    on.tx
      .delete(teamMembers)
      .where(pair(teamMembers, on.team.id, member))
      .run();
    if (on.team.coordinatorId === member) setCoordinator(on, null);
    return 'made';
  },
  coordinator: (on, { member }) => {
    if (!can(on.actor, 'manage-teams')) return undefined;
    if (!isOnIt(on, member)) return { refused: 'notOnTeam' };
    setCoordinator(on, member);
    return 'made';
  },
  // Once for each team: asking again while a request waits changes nothing. After a decline it
  // asks anew, at the end of the queue.
  ask: (on) => {
    const { tx, actor, team, now } = on;
    if (!on.shown.has(actor.id)) return { refused: 'notMember' };
    const before = tx
      .select()
      .from(joinRequests)
      .where(pair(joinRequests, team.id, actor.id));
    if (isOnIt(on, actor.id) || before.get()?.status === 'asked') return 'made';
    tx.delete(joinRequests)
      .where(pair(joinRequests, team.id, actor.id))
      .run();
    const request = { teamId: team.id, memberId: actor.id, status: 'asked' as const };
    tx.insert(joinRequests)
      .values({ ...request, createdAt: now })
      .run();
    return 'made';
  },
  // A lead, or this team's coordinator, answers a request that waits; one answered already is not
  // answered again.
  answer: (on, { member, accept }) => {
    const { tx, team, now } = on;
    const coordinator = coordinatorAsShown(team.coordinatorId, (one) => Boolean(isOnIt(on, one)));
    if (!can(on.actor, 'answer-join-requests', { coordinator })) return undefined;
    const waiting = and(pair(joinRequests, team.id, member), eq(joinRequests.status, 'asked'));
    if (!tx.select().from(joinRequests).where(waiting).get()) return { refused: 'answered' };
    if (!on.shown.has(member)) return { refused: 'notMember' };
    if (!accept) {
      tx.update(joinRequests).set({ status: 'declined', updatedAt: now }).where(waiting).run();
      return 'made';
    }
    tx.delete(joinRequests).where(waiting).run();
    tx.insert(teamMembers)
      .values({ teamId: team.id, memberId: member, createdAt: now })
      .onConflictDoNothing()
      .run();
    stepDone(tx, member, 'team', now);
    return 'made';
  },
};

/**
 * Makes a change to the chapter's teams, for a member who may, by the one permissions function,
 * and answers the teams as they are then. A lead starts a team, adds members of the chapter to it,
 * removes them and names its team coordinator among them; a member asks to join, once for each
 * team, and leaves; a lead or that team's coordinator accepts or declines. A change made twice
 * changes nothing the second time and answers as the first did, but for an answer to a request
 * that was answered already, which is refused.
 */
export function changeTeams(
  tx: Transaction,
  actor: Member,
  change: TeamChange,
  now: Date,
): TeamAnswer {
  if (change.kind === 'start') return start(tx, actor, change.team, now);
  const team = tx.select().from(teams).where(eq(teams.id, change.team)).get();
  if (!team) return { refused: 'noTeam' };
  const shown = new Set(peopleShown(tx).map(({ id }) => id));
  const make = changes[change.kind] as (on: OnTeam, change: TeamChange) => Made;
  const made = make({ tx, actor, team, shown, now }, change);
  return made === 'made' ? teamsFor(tx, actor) : made;
}

/** Starts a team, for a member who may, unless another team of the chapter has its name already. */
function start(tx: Transaction, actor: Member, team: NewTeam, now: Date): TeamAnswer {
  if (!can(actor, 'manage-teams')) return undefined;
  const nameKey = teamNameKey(team.name);
  if (tx.select().from(teams).where(eq(teams.nameKey, nameKey)).get()) return { refused: 'taken' };
  tx.insert(teams)
    .values({ id: crypto.randomUUID(), ...team, nameKey, createdAt: now })
    .run();
  return teamsFor(tx, actor);
}

/** A demo chapter's team, as the demo data writes it: who is on it, and who coordinates it. */
export interface DemoTeam {
  id: string;
  name: string;
  purpose: string;
  coordinatorId: string;
  memberIds: string[];
}

/** Writes a demo chapter's teams, in the store's one step of loading the demo data. */
export function writeDemoTeams(tx: Transaction, demoTeams: DemoTeam[], now: Date): void {
  for (const { memberIds, name, ...team } of demoTeams) {
    tx.insert(teams)
      .values({ ...team, name, nameKey: teamNameKey(name), createdAt: now })
      .run();
    for (const memberId of memberIds) {
      tx.insert(teamMembers).values({ teamId: team.id, memberId, createdAt: now }).run();
      stepDone(tx, memberId, 'team', now);
    }
  }
}
