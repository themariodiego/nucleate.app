import type { Me, OwnProfile } from '@nucleate/shared';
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
 * Takes what the member saved into the shell's one copy of them, so that every screen of the
 * chapter shows it from then on, without asking the chapter again: a whole profile from a save, a
 * photo from its own answer.
 */
export const KeepMe = createContext<(saved: Partial<OwnProfile>) => void>(() => undefined);

/**
 * Takes what a lead saved of the chapter itself, its name and its accent, into the shell's one
 * copy of it, so that every screen of the chapter shows it from then on.
 */
export const KeepChapter = createContext<(saved: Partial<Me['chapter']>) => void>(() => undefined);

/**
 * Whether the screen that is drawn now takes the keyboard on its title: a link led to this record,
 * or the name step stood in its place a moment ago.
 */
export const TitleTakesKeyboard = createContext<boolean | 'ifUnclaimed'>(false);

/**
 * What a screen of a chapter gives its title, so that the title takes the keyboard on arrival from a
 * link that requests it, after the name step, or when the screen explicitly takes it for recovery.
 */
export function useTitleTakesKeyboard(forRecovery = false) {
  const fromLink = useContext(TitleTakesKeyboard);
  const takes = fromLink || forRecovery;
  const ref = useCallback(
    (title: HTMLHeadingElement | null) => {
      // A notification's task may still be loading when the member tabs into the shell.
      if (takes && (takes !== 'ifUnclaimed' || document.activeElement === document.body))
        title?.focus();
    },
    [takes],
  );
  return { ref, tabIndex: takes ? -1 : undefined };
}
