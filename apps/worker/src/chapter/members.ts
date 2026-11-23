import type { MemberChange, Person } from '@nucleate/shared';
import { members, photos } from './schema';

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
 * show it. Everything a member is shown of another is made here, the list of a chapter's people
 * and a person's own page alike, and never from a whole row.
 */
export function seen({
  email,
  showEmail,
  photo,
  ...person
}: Pick<Member, 'id' | 'name' | 'role' | 'status' | 'line' | 'work' | 'skills' | 'wants'> &
  Pick<Member, 'email' | 'showEmail'> & { photo: string | null }): Person {
  const shown = { ...person, photo };
  return showEmail && email ? { ...shown, email } : shown;
}

/** What a member's row becomes with a change: a removed member keeps their name and nothing else they said. */
export function changed(change: MemberChange, now: Date): Partial<Member> {
  if ('role' in change) return { role: change.role, updatedAt: now };
  if (change.status !== 'removed') return { status: change.status, updatedAt: now };
  const forgotten = { line: '', work: '', skills: [], wants: [], timeZone: null, showEmail: false };
  return { ...forgotten, status: 'removed', updatedAt: now };
}

/**
 * Whether a change to one member would leave the chapter without a lead who can open it: the
 * member is its only active lead, and would no longer be one.
 */
export function leavesNoLead(everybody: Member[], member: Member, change: MemberChange): boolean {
  const leading = (one: Pick<Member, 'role' | 'status'>) =>
    one.role === 'lead' && one.status === 'active';
  const leads = everybody.filter(leading);
  const after = { ...member, ...('role' in change ? { role: change.role } : change) };
  return leading(member) && !leading(after) && leads.length === 1;
}
