import { useCallback, useLayoutEffect, useRef } from 'react';

/**
 * For a control whose own answer redraws the page above it, as a choice on Rank brings its board
 * back or takes it away: the control stands where it stood in the window, under the pointer and
 * with the keyboard on it. Give the surface it stands on `ref`, and run the change, the update the
 * answer makes, through `steady`, which measures the surface just before. Once the change is drawn
 * the page scrolls by as much as the surface moved. Where the page cannot scroll that far, at its
 * top or its foot, the surface's own margin takes up the rest: room above it, kept until the next
 * change, or room below it, which is page to scroll. Nothing else sets that surface's margins.
 */
export function useStaysInWindow<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const stood = useRef<number>(undefined);
  useLayoutEffect(() => {
    const surface = ref.current;
    const top = stood.current;
    stood.current = undefined;
    if (!surface || top === undefined) return;
    surface.style.marginTop = '';
    surface.style.marginBottom = '';
    const moved = () => surface.getBoundingClientRect().top - top;
    window.scrollBy(0, moved());
    // What the page could not scroll: a measured room, not a size of the design.
    const short = moved();
    if (short < 0) surface.style.marginTop = `${-short}px`;
    if (short > 0) surface.style.marginBottom = `${short}px`;
    window.scrollBy(0, moved());
  });
  /** Runs `change`; where it changes nothing (it answers false), nothing is kept. */
  const steady = useCallback((change: () => boolean) => {
    stood.current = ref.current?.getBoundingClientRect().top;
    if (!change()) stood.current = undefined;
  }, []);
  return { ref, steady };
}
