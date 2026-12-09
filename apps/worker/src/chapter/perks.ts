import { can, type Role } from '@nucleate/shared';
import {
  qualifiesFor,
  type NewPerk,
  type Perk,
  type PerkRefusal,
  type PerkRule,
  type Perks,
} from '@nucleate/shared/perks';
import { and, asc, desc, eq, gt, lte } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { isActive, shownMembers } from './members';
import { xpBetween } from './rank';
import { members, perkRequests, perks, seasons } from './schema';
import { settingsForWeek } from './settings';

// Perks (story 8.5; docs/GAMIFICATION.md, "Perks"). A lead lists one with how to qualify, by role
// or by XP in the season that runs; a member who qualifies asks for it, once, and a lead who is
// not them confirms it. The app records that, and hands out nothing by itself. Who may list or
// confirm is the one permissions function's, which the store asks before any of these.

interface Actor {
  id: string;
  role: Role;
}
type PerkRow = typeof perks.$inferSelect;

/** A perk's rule as its row keeps it: a role, or else XP. */
const ruleOf = ({ role, xp }: Pick<PerkRow, 'role' | 'xp'>): PerkRule =>
  role ? { by: 'role', role } : { by: 'xp', xp: xp ?? 0 };

/**
 * The season that runs now, and a member's own XP in it so far, as Rank counts a season's
 * (`rankedXpKinds`, never focus time's); `null` where none runs.
 */
function seasonOf(tx: Transaction, memberId: string, now: Date) {
  const season = tx
    .select()
    .from(seasons)
    .where(and(lte(seasons.startsAt, now), gt(seasons.endsAt, now)))
    .get();
  if (!season) return null;
  const xp = xpBetween(tx, season.startsAt, season.endsAt).get(memberId) ?? 0;
  return { name: season.name, xp };
}

/** Who confirmed a request, by name, and when; nobody yet is `null`. */
function confirmation(
  named: Map<string, { name: string }>,
  row: { confirmedAt: Date | null; confirmedById: string | null },
) {
  if (!row.confirmedAt || !row.confirmedById) return null;
  return { at: row.confirmedAt.toISOString(), by: named.get(row.confirmedById)?.name ?? '' };
}

/**
 * The Perks page as one member is told it: every perk, newest first, whether they qualify for it
 * now, and their own request; and the requests of active members they may confirm, by `can`, so
 * never their own: waiting ones first, the oldest first, then confirmed ones, the latest first.
 */
export function perksFor(tx: Transaction, actor: Actor, now: Date): Perks {
  const season = seasonOf(tx, actor.id, now);
  const requests = tx
    .select({ request: perkRequests, perk: perks.name })
    .from(perkRequests)
    .innerJoin(perks, eq(perks.id, perkRequests.perkId))
    .innerJoin(members, and(eq(members.id, perkRequests.memberId), isActive))
    .orderBy(asc(perkRequests.createdAt))
    .all();
  const named = shownMembers(
    tx,
    requests.flatMap(({ request }) => [request.memberId, request.confirmedById ?? '']),
  );
  const mine = new Map(
    requests
      .filter(({ request }) => request.memberId === actor.id)
      .map(({ request }) => [request.perkId, request]),
  );
  const told = tx
    .select()
    .from(perks)
    .orderBy(desc(perks.createdAt), asc(perks.name))
    .all()
    .map((row): Perk => {
      const own = mine.get(row.id);
      const rule = ruleOf(row);
      return {
        ...{ id: row.id, name: row.name, what: row.what, rule },
        qualifies: qualifiesFor(rule, actor.role, season?.xp ?? null),
        mine: own ? { at: own.createdAt.toISOString(), confirmed: confirmation(named, own) } : null,
      };
    });
  const waiting = requests.filter(({ request }) =>
    can(actor, 'confirm-perks', { member: request.memberId }),
  );
  const [open, done] = [
    waiting.filter(({ request }) => !request.confirmedAt),
    waiting
      .filter(({ request }) => request.confirmedAt)
      .sort((one, other) => Number(other.request.confirmedAt) - Number(one.request.confirmedAt)),
  ];
  return {
    memberId: actor.id,
    timeZone: settingsForWeek(tx).timeZone,
    season,
    perks: told,
    requests: [...open, ...done].map(({ request, perk }) => ({
      id: request.id,
      perk,
      member: named.get(request.memberId) ?? { id: request.memberId, name: '', photo: null },
      at: request.createdAt.toISOString(),
      confirmed: confirmation(named, request),
    })),
  };
}

/**
 * Lists a perk under the id the lead's page made. Sent twice, it is the one perk: the same words
 * answer nothing more, other words are refused (`changed`).
 */
export function listPerk(
  tx: Transaction,
  actor: Actor,
  asked: NewPerk,
  now: Date,
): PerkRefusal | undefined {
  const { rule } = asked;
  const values = {
    ...{ name: asked.name, what: asked.what },
    role: rule.by === 'role' ? rule.role : null,
    xp: rule.by === 'xp' ? rule.xp : null,
  };
  const made = tx.select().from(perks).where(eq(perks.id, asked.id)).get();
  if (made) {
    const same = (['name', 'what', 'role', 'xp'] as const).every((at) => made[at] === values[at]);
    return same ? undefined : 'changed';
  }
  tx.insert(perks)
    .values({ id: asked.id, ...values, byId: actor.id, createdAt: now })
    .run();
  return undefined;
}

/**
 * A member's request for a perk they qualify for now, by its rule, asked by the server's clock.
 * Asked twice, it is the one request, whatever they hold by then. Nothing for a perk the chapter
 * does not have.
 */
export function askForPerk(
  tx: Transaction,
  actor: Actor,
  perkId: string,
  now: Date,
): PerkRefusal | boolean {
  const perk = tx.select().from(perks).where(eq(perks.id, perkId)).get();
  if (!perk) return false;
  const asked = and(eq(perkRequests.perkId, perkId), eq(perkRequests.memberId, actor.id));
  if (tx.select().from(perkRequests).where(asked).get()) return true;
  const xp = seasonOf(tx, actor.id, now)?.xp ?? null;
  if (!qualifiesFor(ruleOf(perk), actor.role, xp)) return 'not-qualified';
  tx.insert(perkRequests)
    .values({ id: crypto.randomUUID(), perkId, memberId: actor.id, createdAt: now })
    .run();
  return true;
}

/**
 * A lead's confirmation of an active member's request, by `can`, so never of their own. Confirmed
 * once, it stays as it was: who confirmed it first, and when. Nothing for a request the chapter
 * does not have.
 */
export function confirmPerk(
  tx: Transaction,
  actor: Actor,
  requestId: string,
  now: Date,
): 'not-allowed' | boolean {
  const request = tx
    .select({ memberId: perkRequests.memberId, confirmedAt: perkRequests.confirmedAt })
    .from(perkRequests)
    .innerJoin(members, and(eq(members.id, perkRequests.memberId), isActive))
    .where(eq(perkRequests.id, requestId))
    .get();
  if (!request) return false;
  if (!can(actor, 'confirm-perks', { member: request.memberId })) return 'not-allowed';
  if (request.confirmedAt) return true;
  tx.update(perkRequests)
    .set({ confirmedAt: now, confirmedById: actor.id })
    .where(eq(perkRequests.id, requestId))
    .run();
  return true;
}
