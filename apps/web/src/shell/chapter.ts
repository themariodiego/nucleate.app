import type { Me } from '@nucleate/shared';
import { createContext, useCallback, useContext } from 'react';

/**
 * Who the signed-in person is in the chapter of the address, as the chapter's shell asked it once
 * (`chapter-shell.tsx`). Every screen of a chapter is drawn inside the shell, and only once the
 * one membership check has answered, so it is always there for them.
 */
export const MeInChapter = createContext<Me | undefined>(undefined);

export function useMe(): Me {
  const me = useContext(MeInChapter);
  if (!me) throw new Error('A screen of a chapter is drawn outside its shell.');
  return me;
}

/**
 * Whether the screen that is drawn now takes the keyboard on its title: the name step stood in its
 * place a moment ago, and the step and its keyboard are gone.
 */
export const TitleTakesKeyboard = createContext(false);

/**
 * What a screen of a chapter gives its title, so that the title takes the keyboard when the name
 * step stood in front of the screen a moment ago, and not otherwise.
 */
export function useTitleTakesKeyboard() {
  const takes = useContext(TitleTakesKeyboard);
  const ref = useCallback(
    (title: HTMLHeadingElement | null) => {
      if (takes) title?.focus();
    },
    [takes],
  );
  return { ref, tabIndex: takes ? -1 : undefined };
}
