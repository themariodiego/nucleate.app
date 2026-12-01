import { createContext, useContext, useLayoutEffect } from 'react';
import { text } from '../text';
import { Card } from '../ui/card';
import { waitingBlock, waitingButton, waitingLine } from '../ui/skeleton';

// A reader can move into the shell while either the route code or its data is still on the way.
export const KeepPlaybookFocus = createContext<((claimed: boolean) => void) | null>(null);

export function PlaybookLoading({ mode }: { mode?: 'new' | 'edit' | 'history' | undefined }) {
  const keepFocus = useContext(KeepPlaybookFocus);
  useLayoutEffect(() => {
    const moved = ({ target }: FocusEvent) => {
      if (target instanceof HTMLElement && target !== document.body && !target.closest('main'))
        keepFocus?.(true);
    };
    document.addEventListener('focusin', moved);
    return () => {
      document.removeEventListener('focusin', moved);
    };
  }, [keepFocus]);
  const words = text.playbooks;
  const editor = mode === 'new' || mode === 'edit';
  const title =
    mode === 'new'
      ? words.write
      : mode === 'edit'
        ? words.edit
        : mode === 'history'
          ? words.history
          : text.places.playbooks.name;
  return (
    <Card aria-busy className="grid grid-cols-1 gap-24">
      <div aria-hidden className="grid grid-cols-1 gap-24">
        {waitingLine(title, 'text-title wrap-anywhere sm:text-title-lg')}
        <div className="grid grid-cols-1 gap-16">
          {editor ? (
            <>
              {[words.title, words.category, words.purpose, words.body].map((label) => (
                <div key={label} className="grid gap-8">
                  {waitingLine(label)}
                  {waitingBlock(
                    label === words.body ? 'h-96 rounded-field' : 'h-control rounded-field',
                  )}
                  {label === words.body && waitingLine(words.format)}
                </div>
              ))}
              {waitingButton(words.preview)}
            </>
          ) : (
            <>
              {waitingBlock('h-control rounded-field')}
              {waitingLine(words.empty)}
            </>
          )}
        </div>
      </div>
      <p className="sr-only">{text.load.waiting}</p>
    </Card>
  );
}
