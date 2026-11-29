import type { RefObject } from 'react';
import { text } from '../text';
import { Button } from './button';
import { giveKeyboardTo } from './keyboard';

/**
 * What a card says, under the screen's own title, when what it lists could not be loaded: one
 * line, and Try again, which leaves with the line and hands the keyboard to the screen's main
 * content or to the control that opened the discussion.
 */
export function NotLoaded({
  says,
  retry,
  returnFocus,
}: {
  says: string;
  retry: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  return (
    <div className="grid grid-cols-1 justify-items-start gap-16">
      <p className="text-body-sm text-ink-soft">{says}</p>
      <Button
        variant="secondary"
        onClick={() => {
          giveKeyboardTo(returnFocus?.current ?? null);
          retry();
        }}
      >
        {text.load.retry}
      </Button>
    </div>
  );
}
