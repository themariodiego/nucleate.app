import { useCallback, useRef } from 'react';
import { keyboardIsOnPage } from './keyboard';

/** The guard calls remember before covering private controls. Restore only while the keyboard
 * waits on the page, so somebody who has already chosen a different control keeps it. */
export function useMemberFocus() {
  const key = useRef<string | undefined>(undefined);
  const remember = useCallback(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active.dataset.memberFocus)
      key.current = active.dataset.memberFocus;
  }, []);
  const restore = useCallback((state: string, missing?: (key: string) => boolean) => {
    const saved = key.current;
    if (state !== 'ready' && state !== 'changed' && !(state === 'denied' && saved)) return;
    const wanted = state === 'ready' ? saved : 'reload';
    if (!wanted) return;
    if (!keyboardIsOnPage()) {
      key.current = undefined;
      return;
    }
    const node = document.querySelector<HTMLElement>(`[data-member-focus="${CSS.escape(wanted)}"]`);
    if (node) {
      key.current = undefined;
      node.focus({ preventScroll: true });
      // A recovered action can sit below the viewport after its section was covered.
      // Bring its row (including any inline error) into the document’s padded scroll area.
      (node.closest('[data-member-focus-group]') ?? node).scrollIntoView({ block: 'nearest' });
    } else if (saved && missing?.(saved)) key.current = undefined;
  }, []);
  return { remember, restore };
}
