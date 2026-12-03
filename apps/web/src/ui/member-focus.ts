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
    if (state !== 'ready' && state !== 'changed') return;
    const saved = key.current;
    if (!saved && state !== 'changed') return;
    if (!keyboardIsOnPage()) {
      key.current = undefined;
      return;
    }
    const wanted = state === 'changed' ? 'reload' : saved!;
    const node = document.querySelector<HTMLElement>(`[data-member-focus="${CSS.escape(wanted)}"]`);
    if (node) {
      key.current = undefined;
      node.focus({ preventScroll: true });
    } else if (saved && missing?.(saved)) key.current = undefined;
  }, []);
  return { remember, restore };
}
