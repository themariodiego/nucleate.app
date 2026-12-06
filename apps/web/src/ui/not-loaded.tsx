import { useId, type RefObject } from 'react';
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
  announce,
}: {
  says: string;
  announce?: boolean;
  retry: () => void;
  returnFocus?: RefObject<HTMLElement | null>;
}) {
  const explanation = useId();
  return (
    <div className="grid grid-cols-1 justify-items-start gap-16">
      <p
        id={explanation}
        role={announce ? 'alert' : undefined}
        className="text-body-sm text-ink-soft"
      >
        {says}
      </p>
      <Button
        variant="secondary"
        aria-describedby={announce ? explanation : undefined}
        data-member-focus={announce ? 'retry' : undefined}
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
