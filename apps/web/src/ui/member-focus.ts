import { createContext, useCallback, useRef, type RefObject } from 'react';
import { keyboardIsOnPage } from './keyboard';

/** The resource inside a verified destination may finish opening after the destination itself. */
export const RecordResourceReady = createContext<(() => void) | undefined>(undefined);

/** A verified row can replace a focused editor after its fresh activity arrives. */
export const RecordEditorReady = createContext<((field: HTMLTextAreaElement) => void) | null>(null);

type Selection = [number, number, 'forward' | 'backward' | 'none'];
interface Position {
  key: string;
  selector: string;
  selection?: Selection;
}
const marked = (key: string) => `[data-member-focus="${CSS.escape(key)}"]`;
const editable = (el: Element) =>
  el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement;

function positionOf(active: HTMLElement): Position | undefined {
  let key = active.dataset.memberFocus;
  const name = active.getAttribute('name');
  let selector: string;
  if (key) selector = marked(key);
  else if (active.closest('form[data-member-form]') && name) {
    key = name;
    selector = `form[data-member-form] [name="${CSS.escape(key)}"]`;
    if (active instanceof HTMLInputElement && active.type === 'radio')
      selector += `[value="${CSS.escape(active.value)}"]`;
  } else return;
  const position: Position = { key, selector };
  if (editable(active) && active.selectionStart !== null && active.selectionEnd !== null)
    position.selection = [
      active.selectionStart,
      active.selectionEnd,
      active.selectionDirection ?? 'none',
    ];
  return position;
}

/** Capture before the guard removes private controls. Never move a keyboard that now belongs elsewhere. */
export function useMemberFocus(scope?: RefObject<HTMLElement | null>) {
  const position = useRef<Position | undefined>(undefined);
  const remember = useCallback(() => {
    const active = document.activeElement;
    if (!(active instanceof HTMLElement) || keyboardIsOnPage()) return;
    // A check retried from the failure notice still belongs to the original covered field.
    if (active.dataset.memberFocus === 'retry') return;
    position.current = !scope || scope.current?.contains(active) ? positionOf(active) : undefined;
  }, [scope]);
  const restore = useCallback(
    (state: string, missing?: (key: string) => boolean) => {
      const saved = position.current;
      if (
        state !== 'ready' &&
        state !== 'changed' &&
        !((state === 'denied' || state === 'retry') && saved)
      )
        return;
      const selector =
        state === 'ready' ? saved?.selector : marked(state === 'retry' ? 'retry' : 'reload');
      if (!selector) return;
      const root = scope ? scope.current : document;
      const node = root?.querySelector<HTMLElement>(selector);
      // A closing native sheet can return focus to the field with a collapsed selection.
      if (!keyboardIsOnPage() && document.activeElement !== node) {
        position.current = undefined;
        return;
      }
      if (node) {
        if (state !== 'retry') position.current = undefined;
        node.focus({ preventScroll: true });
        if (state === 'ready' && saved?.selection && editable(node) && node.selectionStart !== null)
          node.setSelectionRange(...saved.selection);
        (node.closest('[data-member-focus-group]') ?? node).scrollIntoView({ block: 'nearest' });
      } else if (state === 'changed' || (saved && missing?.(saved.key)))
        position.current = undefined;
    },
    [scope],
  );
  return { remember, restore };
}
