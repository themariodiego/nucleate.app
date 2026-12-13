import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { ChapterCovered, requiresAccessCheck } from '../api';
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
  return (children: ReactNode, publicFeedback = children) =>
    available && slot ? (
      publicFeedback === null ? null : (
        <PublicFeedback slot={slot}>
          {card ? <Card>{publicFeedback}</Card> : publicFeedback}
        </PublicFeedback>
      )
    ) : (
      children
    );
}

/** The notice can stay refused when the shell verifies successfully. Keep its focused
 * heading and action as the same native nodes while they move back into the route. */
export function ChapterNotice({ children }: { children: ReactNode }) {
  const slot = useContext(Recovery);
  const [notice] = useState(() => document.createElement('div'));
  const inline = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    (slot?.host ?? inline.current)?.append(notice);
    return slot?.claim();
  }, [notice, slot]);
  return (
    <>
      <div className="contents" ref={inline} />
      {createPortal(children, notice)}
    </>
  );
}

export function PrivateRecord({ children }: { children: ReactNode }) {
  return <Recovery value={null}>{children}</Recovery>;
}

const noTicket = () => undefined;
export function ChapterRoute({
  busy,
  retain,
  className,
  denial,
  retry,
  children,
}: {
  busy: boolean;
  retain: boolean;
  className: string;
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
    <main id="main-content" tabIndex={-1} className={className}>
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
    </main>
  );
  const wasCovered = useRef(false);
  useLayoutEffect(() => {
    const returned = wasCovered.current && !denial;
    wasCovered.current = Boolean(denial);
    if (!keyboardIsOnPage() || document.hidden) return;
    // A route can still have its own refusal after the chapter verifies its member.
    // Its restored public notice then owns the keyboard until the reader moves on.
    const control = returned
      ? document.querySelector<HTMLElement>('main [data-chapter-recovery-focus]')
      : denial &&
        (host.querySelector<HTMLElement>('[data-chapter-recovery-focus]') ??
          host.closest('main')?.querySelector<HTMLElement>('[data-member-focus], button, a[href]'));
    control?.focus({ focusVisible: true });
  }, [claimed, denial, host]);
  return (
    <Recovery value={denial && !temporary ? slot : null}>
      <VerifiedPanel data={denial ? undefined : true} ticket={noTicket} fallback={fallback}>
        {() => (
          <main id="main-content" tabIndex={-1} className={className} aria-busy={busy || undefined}>
            <ChapterCovered value={Boolean(denial)}>
              {denial && !retain ? null : children}
            </ChapterCovered>
          </main>
        )}
      </VerifiedPanel>
    </Recovery>
  );
}
