import type { MemberChange, Person, ShownMember } from '@nucleate/shared';
import { eq, inArray } from 'drizzle-orm';
import type { Transaction } from './chapter-store';
import { members, photos } from './schema';

/**
 * A member who can open the chapter: neither paused nor removed. The one condition for it, which
 * the store asks of whoever asks for anything and the teams ask of whoever they show.
 */
export const isActive = eq(members.status, 'active');

type Member = typeof members.$inferSelect;

/** The columns of a member that what others see is made from, with their photo's name. */
export const seenColumns = {
  id: members.id,
  name: members.name,
  role: members.role,
  status: members.status,
  line: members.line,
  work: members.work,
  skills: members.skills,
  wants: members.wants,
  email: members.email,
  showEmail: members.showEmail,
  photo: photos.id,
};

/**
 * A member as the other members of their chapter see them: their email only where they chose to
 * show it, and where their membership stands only to a lead (answer A22). Everything a member is
 * shown of another is made here, the list of a chapter's people and a person's own page alike, and
 * never from a whole row.
 */
export const seen =
  (toLead: boolean) =>
  ({
    email,
    showEmail,
    photo,
    status,
    ...person
  }: Pick<Member, 'id' | 'name' | 'role' | 'status' | 'line' | 'work' | 'skills' | 'wants'> &
    Pick<Member, 'email' | 'showEmail'> & { photo: string | null }): Person => {
    // A paused member's photo is served to nobody (photoFor), so none is named.
    const shown = {
      ...person,
      photo: status === 'active' ? photo : null,
      ...(toLead && { status }),
    };
    return showEmail && email ? { ...shown, email } : shown;
  };

/**
 * A member whom a task or a comment names, its holder, its reviewer, a commenter or somebody
 * mentioned, as the other members see a member (`seen`, the one projection): by name and photo,
 * where a paused member's photo is served to nobody and so named to nobody. The name stays while
 * they are paused or removed, for what they hold and what they wrote.
 */
export function shownMember(tx: Transaction, memberId: string): ShownMember | null {
  return shownMembers(tx, [memberId]).get(memberId) ?? null;
}

/** A statement binds at most 100 values: ids are asked for in lots. */
const lot = 90;

/** The members named, by id, as the other members see each (`shownMember`): one query for each lot of ids. */
export function shownMembers(tx: Transaction, ids: string[]): Map<string, ShownMember> {
  const wanted = [...new Set(ids)];
  const named = new Map<string, ShownMember>();
  for (let from = 0; from < wanted.length; from += lot) {
    const rows = tx
      .select(seenColumns)
      .from(members)
      .leftJoin(photos, eq(photos.memberId, members.id))
      .where(inArray(members.id, wanted.slice(from, from + lot)))
      .all();
    for (const row of rows) {
      const { id, name, photo } = seen(false)(row);
      named.set(id, { id, name, photo });
    }
  }
  return named;
}

/**
 * What a member's row becomes with a change. A removed member keeps their name, for what they did
 * here, and who they are to the directory, so that they can be invited back; nothing else they
 * gave, their email least of all.
 */
export function changed(change: MemberChange, now: Date): Partial<Member> {
  if ('role' in change) return { role: change.role, updatedAt: now };
  if (change.status !== 'removed') return { status: change.status, updatedAt: now };
  const forgotten = {
    email: null,
    line: '',
    work: '',
    skills: [],
    wants: [],
    timeZone: null,
    showEmail: false,
    showWorking: true,
  };
  return { ...forgotten, status: 'removed', updatedAt: now };
}
