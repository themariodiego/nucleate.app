import { api } from '../api';

// Only a destination is kept here. Draft contents stay under their chapter and member's own key.
const key = 'return-to-event-proposals';

export function keepProposalReturn(chapter: string, member: string, item: string) {
  try {
    sessionStorage.setItem(key, JSON.stringify([chapter, member, item]));
  } catch {
    // When this tab cannot keep its destination, sign-in still works.
  }
}

/** After sign-in the chapter itself identifies the member before this tab returns to their proposal. */
export async function proposalAfterSignIn(): Promise<string | undefined> {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    sessionStorage.removeItem(key);
    const saved: unknown = JSON.parse(raw);
    if (!Array.isArray(saved)) return;
    const [chapter, member, item] = saved as unknown[];
    if (typeof chapter !== 'string' || typeof member !== 'string' || typeof item !== 'string')
      return;
    const me = await api.me(encodeURIComponent(chapter));
    if (me.chapter.slug !== chapter || me.member.id !== member) return;
    const list = '/' + encodeURIComponent(chapter) + '/events/proposals';
    return item ? list + '/' + encodeURIComponent(item) : list;
  } catch {
    // No chapter access, no server answer, or no usable saved destination: use the usual way in.
    return undefined;
  }
}
