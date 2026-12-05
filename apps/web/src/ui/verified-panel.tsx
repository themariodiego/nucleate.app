import { createContext, useContext, useCallback, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { keyboardIsOnPage } from './keyboard';

interface MemberTicket {
  current(): boolean;
  resume(deliver: () => void): Promise<boolean>;
}
type Tickets = () => MemberTicket | undefined;
const TicketsContext = createContext<Tickets>(() => undefined);
export const useVerifiedTickets = () => useContext(TicketsContext);

/** Keep the verified member's fields and native selection off-document while their tab is checked.
 * Mount a separate panel for each owning member. Only a fresh owner's read can reattach it. */
export function VerifiedPanel<T>({
  data,
  fallback,
  ticket,
  children,
}: {
  data: T | undefined;
  fallback: ReactNode;
  ticket: Tickets;
  children: (data: T) => ReactNode;
}) {
  const [host] = useState(() => {
    const node = document.createElement('div');
    node.className = 'contents';
    return node;
  });
  const [last, setLast] = useState(data);
  if (data !== undefined && last !== data) setLast(data);
  const focus = useRef<HTMLElement | null>(null);
  const attach = useCallback(
    (slot: HTMLDivElement | null) => {
      if (!slot) return;
      slot.append(host);
      if (focus.current?.isConnected && keyboardIsOnPage())
        focus.current.focus({ preventScroll: true });
      return () => {
        const active = document.activeElement;
        focus.current = active instanceof HTMLElement && host.contains(active) ? active : null;
        host.remove();
      };
    },
    [host],
  );
  return (
    <>
      {data !== undefined ? <div className="contents" ref={attach} /> : fallback}
      {last !== undefined &&
        createPortal(
          <TicketsContext value={ticket}>{children(data ?? last)}</TicketsContext>,
          host,
        )}
    </>
  );
}
