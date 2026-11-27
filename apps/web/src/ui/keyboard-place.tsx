import { useLayoutEffect, useRef, type FocusEvent, type ReactNode, type RefObject } from 'react';
import { giveKeyboardTo } from './keyboard';

/**
 * A place on a screen whose control gives way to another as things change: Ask to join to Leave
 * team, a form to the sentence that says it is no longer needed, and back again when a change is
 * refused. One rule: when the control that has the keyboard here is taken away or hidden, the
 * keyboard goes to what now stands here, a button or a select first, else its sentence (one that
 * can be given the keyboard, `tabIndex={-1}`); and when nothing stands here any more, as after a
 * task is assigned away or claimed by somebody else, to `elseTo`, the line that says what became
 * of it (one that can be given the keyboard), else to the screen's main content. The keyboard is
 * never left on the page. Once the keyboard has gone somewhere else, nothing here takes it back.
 */
export function KeyboardPlace({
  elseTo,
  children,
}: {
  /** Where the keyboard goes when nothing stands here any more. */
  elseTo?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  const place = useRef<HTMLDivElement>(null);
  // The control here that has, or last had, the keyboard; nothing once it has moved elsewhere.
  const holder = useRef<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const was = holder.current;
    if (!was || (was.isConnected && was.getClientRects().length > 0)) return;
    const active = document.activeElement;
    if (active !== document.body && active !== was) return;
    const here = place.current;
    const next =
      here?.querySelector<HTMLElement>('button, select') ??
      here?.querySelector<HTMLElement>('[tabindex="-1"]:not(:empty)');
    holder.current = next ?? null;
    if (next) next.focus();
    else giveKeyboardTo(elseTo?.current ?? null);
  });
  return (
    <div
      ref={place}
      className="grid grid-cols-1"
      onFocus={(event: FocusEvent<HTMLDivElement>) => {
        holder.current = event.target;
      }}
      onBlur={(event: FocusEvent<HTMLDivElement>) => {
        const to = event.relatedTarget;
        if (to instanceof Node && !event.currentTarget.contains(to)) holder.current = null;
      }}
    >
      {children}
    </div>
  );
}
