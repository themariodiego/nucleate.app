import { createContext, useCallback, useRef, useState, type ReactNode } from 'react';
import { useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Card } from './card';
import { keyboardIsOnPage } from './keyboard';

/** The notification and the record may each cover the same card first on departure. */
export function useReadingLayout() {
  const card = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  return {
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

export function useReadingTitle(recovery: boolean) {
  const { ref: takeKeyboard, tabIndex } = useTitleTakesKeyboard(recovery);
  const ref = useCallback(
    (title: HTMLHeadingElement | null) => {
      if (!keyboardIsOnPage()) return;
      if (recovery) title?.focus({ preventScroll: true });
      else takeKeyboard(title);
    },
    [recovery, takeKeyboard],
  );
  return { ref, tabIndex };
}
