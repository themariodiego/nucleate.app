import { useSyncExternalStore } from 'react';

/**
 * Whether the window is as wide as the design guide's `lg`, from which a page may use several
 * columns (`--breakpoint-lg` in styles.css, read from the page so that the number lives there
 * alone). It follows the window as it is resized, and is false where there is no window to ask.
 */
export function useWideWindow(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const query = wide();
      query.addEventListener('change', onChange);
      return () => {
        query.removeEventListener('change', onChange);
      };
    },
    () => wide().matches,
    () => false,
  );
}

// With no token to read, as in a page without the stylesheet, no window is wide.
const wide = () => {
  const lg = getComputedStyle(document.documentElement).getPropertyValue('--breakpoint-lg').trim();
  return matchMedia(lg ? `(width >= ${lg})` : 'not all');
};
