import { api } from '../api';
import { clearLastPlace } from '../pwa/last-place';

// Only a destination is kept here. Draft contents stay under their chapter and member's own key.
const key = 'return-to-event-proposals';

export function keepProposalReturn(
  chapter: string,
  member: string,
  item: string,
  section: 'proposals' | 'review' | 'drafts' = 'proposals',
) {
  try {
    sessionStorage.setItem(key, JSON.stringify([chapter, member, item, section]));
  } catch {
    // When this tab cannot keep its destination, sign-in still works.
  }
}

/**
 * After sign-in the chapter itself identifies the member before this tab returns to their proposal.
 * If a different member signed in or verification fails, wipes all stored drafts via `clearLastPlace()`
 * so the previous member's unsent proposal never stays in `sessionStorage` on a shared tab.
 */
export async function proposalAfterSignIn(
  loadMe: (
    chapter: string,
    member: string,
  ) => Promise<{ chapter: { slug: string }; member: { id: string } }> = api.me,
): Promise<string | undefined> {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return;
    sessionStorage.removeItem(key);
    const saved: unknown = JSON.parse(raw);
    if (!Array.isArray(saved)) {
      clearLastPlace();
      return;
    }
    const [chapter, member, item, section = 'proposals'] = saved as unknown[];
    if (
      typeof chapter !== 'string' ||
      typeof member !== 'string' ||
      !member ||
      typeof item !== 'string'
    ) {
      clearLastPlace();
      return;
    }
    const me = await loadMe(encodeURIComponent(chapter), member);
    if (me.chapter.slug !== chapter || me.member.id !== member) {
      clearLastPlace();
      return;
    }
    if (section !== 'proposals' && section !== 'review' && section !== 'drafts') {
      clearLastPlace();
      return;
    }
    const list = '/' + encodeURIComponent(chapter) + '/events/' + section;
    return item ? list + '/' + encodeURIComponent(item) : list;
  } catch {
    // Verification failed (e.g. 412 member mismatch or no chapter access): wipe leftover drafts.
    clearLastPlace();
    return undefined;
  }
}
