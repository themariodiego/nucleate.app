import {
  Activity,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import type { NotificationTarget } from '@nucleate/shared';
import { ToastScope } from '../ui/toast';
import { TitleTakesKeyboard } from '../shell/chapter';
import { keyboardIsOnPage } from '../ui/keyboard';

/** Keep this verified record's React state and native editor selection across a temporary
 * check. Disconnect its effects and remove its entire DOM from the document while covered. */
export function RecordDestination({
  kind,
  beforeCover,
  children,
  fallback,
}: {
  kind: NotificationTarget['kind'] | undefined;
  beforeCover: RefObject<(() => void) | null>;
  children: ReactNode;
  fallback: ReactNode;
}) {
  const [record] = useState(() => {
    const node = document.createElement('div');
    node.className = 'contents';
    return node;
  });
  const [opened, setOpened] = useState(kind);
  if (kind && opened !== kind) setOpened(kind);
  const visible = kind !== undefined;
  const place = useRef<HTMLElement | null>(null);
  const attach = useCallback(
    (parent: HTMLDivElement | null) => {
      // Removing this parent disconnects its whole subtree. Reuse the same portal container
      // when the member returns, before any reconnected route title can take the keyboard.
      if (!parent || record.parentNode === parent) return;
      parent.append(record);
      if (place.current?.isConnected && keyboardIsOnPage()) place.current.focus();
    },
    [record],
  );
  useLayoutEffect(() => {
    if (!visible) return;
    beforeCover.current = () => {
      const active = document.activeElement;
      place.current = active instanceof HTMLElement && record.contains(active) ? active : null;
    };
    return () => {
      beforeCover.current = null;
    };
  }, [visible, beforeCover, record]);

  return (
    <ToastScope>
      {visible ? <div className="contents" ref={attach} /> : fallback}
      {opened &&
        createPortal(
          // A scheduled event already has a member guard and pending signup tickets. Its guard
          // must follow the real tab while the outer record is detached so it can reconcile.
          <Activity mode={visible || opened === 'scheduled-event' ? 'visible' : 'hidden'}>
            <TitleTakesKeyboard value="ifUnclaimed">{children}</TitleTakesKeyboard>
          </Activity>,
          record,
        )}
    </ToastScope>
  );
}
