import {
  Activity,
  useContext,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import type { RecordTarget } from './notification-entry';
import { HandInOwner } from '../tasks/hand-in-draft';
import { ToastScope } from '../ui/toast';
import { focusPanelRecovery } from '../ui/verified-panel';
import { ReadingLayout } from '../ui/reading-card';
import { TitleTakesKeyboard } from '../shell/chapter';
import { giveKeyboardTo, keyboardIsOnPage } from '../ui/keyboard';
import { RecordEditorReady, RecordResourceReady, useMemberFocus } from '../ui/member-focus';

/** Keep this verified record's React state and native editor selection across a temporary
 * check. Remove its entire DOM from the document while covered. */
export function RecordDestination({
  kind,
  currentVisit,
  beforeCover,
  children,
  fallback,
}: {
  kind: RecordTarget['kind'] | undefined;
  currentVisit: (() => boolean) | undefined;
  beforeCover: RefObject<(() => boolean) | null>;
  children: ReactNode;
  fallback: ReactNode;
}) {
  const [record] = useState(() => {
    const node = document.createElement('div');
    node.className = 'contents';
    return node;
  });
  const scope = useRef(record);
  const { remember, restore } = useMemberFocus(scope);
  const [opened, setOpened] = useState(kind);
  if (kind && opened !== kind) setOpened(kind);
  const visible = kind !== undefined;
  const layout = useContext(ReadingLayout);
  const finishRetry = layout?.finishRetry;
  const failedRetries = layout?.failedRetries;
  const measured = finishRetry !== undefined;
  const place = useRef<HTMLElement | null>(null);
  const savedFocusVersion = useRef<number>(undefined);
  const sheetSelection = useRef(false);
  const editorReady = useCallback(
    (field: HTMLTextAreaElement) => {
      // The first reattached row is still waiting for its activity. Only its verified replacement
      // may consume the saved selection, and only if the keyboard has stayed on the page.
      if (
        field.isConnected &&
        !document.activeElement?.closest('dialog:modal') &&
        place.current &&
        !place.current.isConnected &&
        Array.from(
          field.closest('li')?.querySelectorAll<HTMLElement>('[data-member-focus]') ?? [],
        ).some((control) => control.dataset.memberFocus === place.current?.dataset.memberFocus)
      )
        restore('ready');
    },
    [restore],
  );
  const restorePlace = useCallback(() => {
    if (savedFocusVersion.current !== failedRetries?.current) place.current = null;
    if (keyboardIsOnPage()) {
      if (place.current?.isConnected) {
        place.current.focus({ preventScroll: measured });
        const key = place.current.dataset.memberFocus;
        if (sheetSelection.current && (key?.startsWith('hand-in-') || key === 'new-comment')) {
          restore('ready');
          sheetSelection.current = false;
        }
      } else if (place.current?.dataset.memberFocus) {
        const key = place.current.dataset.memberFocus;
        // A verified row replacement can mount inside an inner VerifiedPanel while it is still
        // detached, so editorReady saw isConnected=false; restore it once the panel reattaches.
        if (
          record.isConnected &&
          record.querySelector(`[data-member-focus="${CSS.escape(key)}"]`)
        ) {
          restore('ready');
        } else {
          // An inline row can still be awaiting its fresh answer on a second return.
          // Main holds the keyboard until that row mounts, ahead of the reconnecting title.
          giveKeyboardTo(null);
        }
      }
    }
  }, [record, restore, measured, failedRetries]);
  const attach = useCallback(
    (parent: HTMLDivElement | null) => {
      // Removing this parent disconnects its whole subtree. Reuse the same portal container
      // when the member returns, before any reconnected route title can take the keyboard.
      if (!parent || record.parentNode === parent) return;
      parent.append(record);
      restorePlace();
      if (finishRetry) {
        focusPanelRecovery(record.querySelector('[data-panel-recovery="true"]'));
        finishRetry(record);
      }
    },
    [record, restorePlace, finishRetry],
  );
  const rememberPlace = useCallback(() => {
    const active = document.activeElement;
    if (active?.closest('dialog:modal') && !record.contains(active)) return;
    remember();
    // Between two checks the focused row can still be absent. Keep its logical position.
    if (!keyboardIsOnPage()) {
      place.current = active instanceof HTMLElement && record.contains(active) ? active : null;
      savedFocusVersion.current = failedRetries?.current;
    }
  }, [record, remember, failedRetries]);
  useLayoutEffect(() => {
    if (!visible) return;
    beforeCover.current = () => {
      rememberPlace();
      return record.contains(document.activeElement);
    };
    return () => {
      beforeCover.current = null;
    };
  }, [visible, beforeCover, rememberPlace, record]);

  // These records verify their own content on every tab return. Keep that guard
  // subscribed even while the outer notification is rechecking its recipient.
  const verifiesWhileDetached =
    opened === 'scheduled-event' || opened === 'wrap-up' || opened === 'partner' || measured;
  const contents = (
    <>
      {visible ? <div className="contents" ref={attach} /> : fallback}
      {opened &&
        (visible || opened === 'task' || opened === 'playbook' || verifiesWhileDetached) &&
        createPortal(
          <Activity mode={visible || verifiesWhileDetached ? 'visible' : 'hidden'}>
            <RecordResourceReady value={restorePlace}>
              <RecordEditorReady value={editorReady}>
                <TitleTakesKeyboard value="ifUnclaimed">{children}</TitleTakesKeyboard>
              </RecordEditorReady>
            </RecordResourceReady>
          </Activity>,
          record,
        )}
    </>
  );
  return (
    <ToastScope current={currentVisit}>
      {opened === 'task' ? (
        <HandInOwner
          focus={{
            remember: () => {
              rememberPlace();
              sheetSelection.current = true;
            },
            restore: () => {
              if (record.isConnected) {
                restore('ready');
                sheetSelection.current = false;
              }
            },
          }}
        >
          {contents}
        </HandInOwner>
      ) : (
        contents
      )}
    </ToastScope>
  );
}
