import { useEffect, useRef } from 'react';
import { Button } from './button';
import { oncePerGesture, restOfGestureGoesNowhere } from './keyboard';
import { Sheet } from './sheet';

/** What the sheet asks, and the two answers: the one that does the thing, and the one that changes nothing. */
export interface Asked {
  title: string;
  means: string;
  confirm: string;
  cancel: string;
}

/**
 * The question before something goes, a comment (story 3.6) or a template (story 3.8): what is
 * asked, what it means, then the answer that does it and Cancel last, at the bottom, where a second
 * tap on a phone lands once the sheet has risen under the finger, and with the keyboard (the one
 * rule for a sheet's buttons, `docs/DESIGN.md`), there too when a covered screen opens it again
 * (`data-sheet-start`, `VerifiedPanel`). The rest of the gesture that pressed the answer
 * goes nowhere, so that nothing under the sheet is pressed as it closes.
 */
export function AskSheet({
  open,
  asked,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  asked: Asked;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) cancel.current?.focus();
  }, [open]);
  return (
    <Sheet label={asked.title} open={open} onClose={onCancel}>
      <div className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          {/* A name in the question may be one word longer than the sheet: it breaks inside. */}
          <h2 className="text-title-sm wrap-anywhere">{asked.title}</h2>
          <p className="text-body-sm text-ink-soft">{asked.means}</p>
        </div>
        <div className="grid grid-cols-1 gap-12">
          <Button
            {...oncePerGesture(() => {
              restOfGestureGoesNowhere();
              onConfirm();
            })}
          >
            {asked.confirm}
          </Button>
          <Button ref={cancel} data-sheet-start variant="secondary" {...oncePerGesture(onCancel)}>
            {asked.cancel}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
