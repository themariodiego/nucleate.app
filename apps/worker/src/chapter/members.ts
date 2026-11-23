import type { MemberChange, Person } from '@nucleate/shared';
import { eq } from 'drizzle-orm';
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
  };
  return { ...forgotten, status: 'removed', updatedAt: now };
}
