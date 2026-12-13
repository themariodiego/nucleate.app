import { useBlocker } from '@tanstack/react-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { pwaState } from '../pwa/boot';
import { taskWords } from '../text';
import { Button } from './button';
import { giveKeyboardTo, oncePerGesture, restOfGestureGoesNowhere } from './keyboard';
import { Sheet } from './sheet';

const words = taskWords.leave;

/**
 * The question a form asks before its words are lost: "Leave without saving?", in a sheet, with
 * "Leave" and then "Stay", the primary button, which has the keyboard. Stay stands last, at the
 * bottom: on a phone the sheet rises from the bottom, under the finger that tapped a place on the
 * bar, so a second tap lands on Stay and loses nothing, and a held key repeats neither. Leave
 * takes the sheet away, so the rest of its gesture presses nothing on the page under it. Escape
 * and a press on the dimmed page stay too.
 */
export function LeaveSheet({
  open,
  onStay,
  onLeave,
}: {
  open: boolean;
  onStay: () => void;
  onLeave: () => void;
}) {
  const stay = useRef<HTMLButtonElement>(null);
  // Once the sheet is open (its own effect opens it first): the keyboard on Stay, not on Leave.
  useEffect(() => {
    if (open) stay.current?.focus();
  }, [open]);
  return (
    <Sheet label={words.title} open={open} onClose={onStay}>
      <div className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h2 className="text-title-sm">{words.title}</h2>
          <p className="text-body-sm text-ink-soft">{words.means}</p>
        </div>
        <div className="grid grid-cols-1 gap-12">
          <Button
            variant="secondary"
            {...oncePerGesture(() => {
              restOfGestureGoesNowhere();
              onLeave();
            })}
          >
            {words.leave}
          </Button>
          <Button ref={stay} {...oncePerGesture(onStay)}>
            {words.stay}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}

/**
 * Keeps what somebody typed from being lost without a word (stories 3.1 and 3.4). While `isDirty`
 * answers true, every way out of the screen asks first (`LeaveSheet`): a place on the rail, Cancel,
 * the back button, and leaving the app or closing the tab, where the browser asks in its own
 * words. `isDirty` is asked as things are at that moment, so a form that has just been saved says
 * it is not, and the Board follows at once. After Leave the keyboard goes to the screen's main
 * content, as it does after a publish, and never stays on the sheet that has gone. What is handed
 * back is the sheet, for the form to draw inside itself.
 */
export function useLeaveGuard(
  isDirty: () => boolean,
  focus?: { remember: () => void; restore: () => void },
): ReactNode {
  const latest = useRef({ isDirty, focus });
  useEffect(() => {
    latest.current = { isDirty, focus };
  });
  const blocker = useBlocker({
    shouldBlockFn: () => {
      const blocked = latest.current.isDirty();
      if (blocked) latest.current.focus?.remember();
      return blocked;
    },
    enableBeforeUnload: () => !pwaState.updating && latest.current.isDirty(),
    withResolver: true,
  });
  const blocked = blocker.status === 'blocked';
  // Retiring a member's draft also cancels any unresolved navigation from that visit.
  useEffect(() => {
    const reset = blocker.reset;
    return () => reset?.();
  }, [blocker.reset]);
  // Whether Leave was pressed: the keyboard then goes to the main content once the sheet has
  // closed, which happens as the blocker lets the navigation go on, or as the form leaves with it.
  const leaving = useRef(false);
  const staying = useRef(false);
  useEffect(() => {
    if (!blocked && staying.current) {
      staying.current = false;
      latest.current.focus?.restore();
    }
    if (!blocked && leaving.current) {
      leaving.current = false;
      giveKeyboardTo(null);
    }
  }, [blocked]);
  useEffect(
    () => () => {
      if (leaving.current) giveKeyboardTo(null);
    },
    [],
  );
  return (
    <LeaveSheet
      open={blocked}
      onStay={() => {
        staying.current = true;
        blocker.reset?.();
      }}
      onLeave={() => {
        leaving.current = true;
        blocker.proceed?.();
      }}
    />
  );
}
