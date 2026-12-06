import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Card } from './card';
import { RecordResourceReady } from './member-focus';
import { giveKeyboardTo, keyboardIsOnPage } from './keyboard';

/** The notification and the record may each cover the same card first on departure. */
export function useReadingLayout() {
  const card = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  const pendingRetry = useRef(false);
  const failedRetries = useRef(0);
  const finishRetry = useCallback((host: HTMLElement) => {
    if (!pendingRetry.current || !host.isConnected) return;
    const heading = host.querySelector<HTMLHeadingElement>('[data-reading-title]');
    if (!heading) return;
    pendingRetry.current = false;
    if (keyboardIsOnPage() && !document.hidden) heading.focus({ preventScroll: true });
  }, []);
  return {
    retry(check: () => void) {
      pendingRetry.current = true;
      giveKeyboardTo(null);
      check();
    },
    pendingRetry,
    failedRetries,
    finishRetry,
    card,
    height,
    measure: () => {
      if (card.current?.isConnected) setHeight(card.current.getBoundingClientRect().height);
    },
  };
}

export const ReadingLayout = createContext<ReturnType<typeof useReadingLayout> | undefined>(
  undefined,
);

export function ReadingWait({
  height,
  children,
}: {
  height: number | undefined;
  children: ReactNode;
}) {
  return (
    <Card aria-busy style={{ height }}>
      {height === undefined ? (
        children
      ) : (
        <p aria-hidden className="sticky top-16 text-body-sm text-ink-soft">
          {text.load.waiting}
        </p>
      )}
    </Card>
  );
}

/** Either host can attach last. A saved control has first claim on the keyboard. */
export function useReadingAttach(layout: ReturnType<typeof useReadingLayout>, recovery: boolean) {
  const onAttach = useContext(RecordResourceReady);
  const { finishRetry, pendingRetry, failedRetries } = layout;
  useLayoutEffect(() => {
    // A refused retry is over even if the notification still covers its recovery.
    if (recovery && pendingRetry.current) {
      pendingRetry.current = false;
      failedRetries.current++;
    }
  }, [recovery, pendingRetry, failedRetries]);
  return useCallback(
    (host: HTMLElement) => {
      onAttach?.();
      finishRetry(host);
    },
    [onAttach, finishRetry],
  );
}

export function useReadingTitle() {
  const { ref: takeKeyboard } = useTitleTakesKeyboard();
  const ref = useCallback(
    (title: HTMLHeadingElement | null) => {
      if (keyboardIsOnPage()) takeKeyboard(title);
    },
    [takeKeyboard],
  );
  return { ref, tabIndex: -1, 'data-reading-title': true };
}
