import {
  createContext,
  useContext,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { TitleTakesKeyboard } from '../shell/chapter';
import { keyboardIsOnPage } from './keyboard';

interface MemberTicket {
  current(): boolean;
  resume(deliver: () => void): Promise<boolean>;
}
type Tickets = () => MemberTicket | undefined;
const TicketsContext = createContext<Tickets>(() => undefined);
export const useVerifiedTickets = () => useContext(TicketsContext);

/** A recovery that finished off-document can claim the keyboard once its outer record attaches. */
export function focusPanelRecovery(cover: HTMLElement | null) {
  if (!cover?.isConnected || !keyboardIsOnPage() || document.hidden) return;
  const target =
    cover.querySelector<HTMLElement>('[data-member-focus]') ?? cover.querySelector('h1');
  if (target) {
    if (target.tagName === 'H1') target.tabIndex = -1;
    target.focus();
  }
}

/** Keep the verified member's fields and native selection off-document while their tab is checked.
 * Mount a separate panel for each owning member. Only a fresh owner's read can reattach it, with
 * the keyboard where it was, or in a sheet that was open too where the panel keeps its sheets. */
export function VerifiedPanel<T>({
  data,
  fallback,
  recovery,
  ticket,
  onAttach,
  resolveFocus,
  focusVersion,
  keepsSheets,
  children,
}: {
  data: T | undefined;
  fallback: ReactNode;
  recovery?: boolean;
  ticket: Tickets;
  onAttach?: ((host: HTMLElement) => void) | undefined;
  /** Where a reader continues if their focused directory control is no longer available. */
  resolveFocus?: (host: HTMLElement, previous?: HTMLElement) => HTMLElement | null | undefined;
  /** A later keyboard gesture can retire a control saved before the panel was covered. */
  focusVersion?: RefObject<number>;
  /** A sheet open as the panel is covered is open again when it comes back, with the keyboard on its
   * start, unless the keyboard was put elsewhere meanwhile, which closes it; elsewhere the screen
   * closes it. */
  keepsSheets?: boolean;
  children: (data: T) => ReactNode;
}) {
  const [host] = useState(() => {
    const node = document.createElement('div');
    node.className = 'contents';
    return node;
  });
  const [last, setLast] = useState(data);
  if (data !== undefined && last !== data) setLast(data);
  const focus = useRef<{
    control: HTMLElement;
    top: number;
    offscreenAt: number | undefined;
    version: number | undefined;
  }>(undefined);
  const readingAt = useRef<number>(undefined);
  const cover = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (recovery) focusPanelRecovery(cover.current);
  }, [recovery, fallback]);
  const attach = useCallback(
    (slot: HTMLDivElement | null) => {
      if (!slot) return;
      host.inert = false;
      slot.append(host);
      const saved = focus.current?.version === focusVersion?.current ? focus.current : undefined;
      const restore = keyboardIsOnPage();
      // A sheet left open as the panel was covered comes back without its modality. Where the
      // panel keeps its sheets it is a sheet again, unless the keyboard went elsewhere meanwhile:
      // then it stays closed, and the keyboard where it was put, as People's does.
      const reopened: HTMLDialogElement[] = [];
      if (keepsSheets)
        for (const sheet of host.querySelectorAll('dialog'))
          if (sheet.open && !sheet.matches(':modal')) {
            sheet.close();
            if (restore) {
              sheet.showModal();
              reopened.push(sheet);
            }
          }
      const place = resolveFocus ? resolveFocus(host, saved?.control) : saved?.control;
      if (saved && place?.isConnected && restore) {
        place.focus({ preventScroll: true });
        const rect = place.getBoundingClientRect();
        if (place === saved.control && saved.offscreenAt !== undefined)
          window.scrollTo(0, saved.offscreenAt);
        else if (saved.top >= 0 && saved.top + rect.height <= innerHeight)
          window.scrollBy(0, rect.top - saved.top);
        else place.scrollIntoView({ block: 'nearest' });
      } else if (readingAt.current !== undefined && keyboardIsOnPage())
        window.scrollTo(0, readingAt.current);
      // A sheet opened again starts where it starts on opening, on its answer that changes
      // nothing (`data-sheet-start`), never on the one that does the thing.
      for (const sheet of reopened)
        sheet.querySelector<HTMLElement>('[data-sheet-start]')?.focus({ preventScroll: true });
      onAttach?.(host);
      return () => {
        const active = document.activeElement;
        focus.current = undefined;
        if (active instanceof HTMLElement && host.contains(active)) {
          const { top, bottom } = active.getBoundingClientRect();
          // The reader may have scrolled away from the control that still owns the keyboard.
          focus.current = {
            control: active,
            version: focusVersion?.current,
            top,
            offscreenAt: bottom <= 0 || top >= innerHeight ? scrollY : undefined,
          };
        }
        // Retiring an old keyboard target still leaves the reader at the same line.
        readingAt.current =
          keyboardIsOnPage() || (focusVersion && focus.current) ? scrollY : undefined;
        host.inert = true;
        host.remove();
      };
    },
    [host, onAttach, resolveFocus, focusVersion, keepsSheets],
  );
  return (
    <>
      {data !== undefined ? (
        <div className="contents" ref={attach} />
      ) : (
        fallback && (
          <div className="contents" ref={cover} data-panel-recovery={recovery}>
            <TitleTakesKeyboard value={false}>{fallback}</TitleTakesKeyboard>
          </div>
        )
      )}
      {last !== undefined &&
        createPortal(
          <TicketsContext value={ticket}>{children(data ?? last)}</TicketsContext>,
          host,
        )}
    </>
  );
}
