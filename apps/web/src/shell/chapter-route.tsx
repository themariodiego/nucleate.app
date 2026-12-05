import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { requiresAccessCheck } from '../api';
import { text } from '../text';
import { Card } from '../ui/card';
import { keyboardIsOnPage } from '../ui/keyboard';
import { MemberChanged } from '../ui/member-changed';
import { NotLoaded } from '../ui/not-loaded';
import { VerifiedPanel } from '../ui/verified-panel';

interface RecoverySlot {
  host: HTMLElement;
  claim: () => () => void;
}
const Recovery = createContext<RecoverySlot | null>(null);

function PublicFeedback({ slot, children }: { slot: RecoverySlot; children: ReactNode }) {
  useLayoutEffect(slot.claim, [slot]);
  return createPortal(children, slot.host);
}

/** Only public route feedback may be drawn outside the detached member-owned subtree. */
export function useChapterRecovery(available = true, card = false) {
  const slot = useContext(Recovery);
  return (children: ReactNode) =>
    available && slot ? (
      <PublicFeedback slot={slot}>{card ? <Card>{children}</Card> : children}</PublicFeedback>
    ) : (
      children
    );
}

export function PrivateRecord({ children }: { children: ReactNode }) {
  return <Recovery value={null}>{children}</Recovery>;
}

const noTicket = () => undefined;
export function ChapterRoute({
  denial,
  retry,
  children,
}: {
  denial: { error: unknown } | undefined;
  retry: () => void;
  children: ReactNode;
}) {
  const [host] = useState(() => document.createElement('div'));
  const [claimed, setClaimed] = useState(0);
  const slot = useMemo(
    () => ({
      host,
      claim() {
        setClaimed((n) => n + 1);
        return () => {
          setClaimed((n) => n - 1);
        };
      },
    }),
    [host],
  );
  const attach = useCallback(
    (node: HTMLDivElement | null) => {
      if (node) node.append(host);
    },
    [host],
  );
  const temporary = denial && !requiresAccessCheck(denial.error);
  const fallback = (
    <>
      <div className="contents" ref={attach} />
      {(!claimed || temporary) && (
        <Card className="grid gap-16">
          {temporary ? (
            <NotLoaded announce says={text.load.checkConnection} retry={retry} />
          ) : (
            <MemberChanged error={denial?.error} heading />
          )}
        </Card>
      )}
    </>
  );
  useLayoutEffect(() => {
    if (!denial || !keyboardIsOnPage() || document.hidden) return;
    const main = host.closest('main');
    const control = main?.querySelector<HTMLElement>(
      '[data-chapter-recovery-focus], [data-member-focus], button, a[href]',
    );
    control?.focus();
  }, [claimed, denial, host]);
  return (
    <Recovery value={denial && !temporary ? slot : null}>
      <VerifiedPanel data={denial ? undefined : true} ticket={noTicket} fallback={fallback}>
        {() => children}
      </VerifiedPanel>
    </Recovery>
  );
}
