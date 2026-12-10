import type { Perks } from '@nucleate/shared/perks';
import { requiresAccessCheck, wasAnswered } from '../api';
import { perkWords as words } from '../text';
import { useToast } from '../ui/toast';
import type { useMemberRows } from '../use-member-rows';
import { perksApi } from './perks-api';

// What the Perks page's two cards share: how a change is sent, and the sentence a button gives way to.

export type Loaded = ReturnType<typeof useMemberRows<Perks>>;

/** A sentence a control gives way to, which can be given the keyboard (`KeyboardPlace`). */
export const said = (words: string) => (
  <p tabIndex={-1} className="text-body-sm text-ink-soft">
    {words}
  </p>
);

/**
 * Sends one change of the page for the member it was verified for, and shows the answer only
 * while that still holds. Refused because they no longer qualify, or with no answer, the page is
 * read again, since the server may have taken it all the same.
 */
export function useChange(loaded: Loaded) {
  const showToast = useToast();
  return async (send: () => Promise<Perks>, done: string) => {
    const ticket = loaded.guard.ticket();
    try {
      if (!ticket) return;
      const data = await send();
      if (ticket.update({ memberId: data.memberId, data })) showToast({ message: done });
    } catch (error) {
      if (!ticket?.current()) return;
      if (requiresAccessCheck(error)) {
        loaded.guard.deny(error);
        return;
      }
      const refused = (await perksApi.refused(error)) === 'not-qualified';
      const answered = !refused && wasAnswered(error);
      showToast({
        message: refused ? words.notQualified : answered ? words.notSaved : words.noAnswer,
      });
      if (!answered) loaded.refresh();
    }
  };
}
