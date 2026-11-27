import { useBlocker } from '@tanstack/react-router';
import { useEffect, useRef, type ReactNode } from 'react';
import { text } from '../text';
import { Button } from './button';
import { Sheet } from './sheet';

const words = text.tasks.leave;

/**
 * Keeps what somebody typed from being lost without a word (stories 3.1 and 3.4). While `isDirty`
 * answers true, every way out of the screen asks first: a place on the rail, Cancel, the back
 * button, and leaving the app or closing the tab, where the browser asks in its own words. The
 * question is a sheet with "Stay", which keeps the words and has the keyboard, and "Leave", which
 * lets them go; Escape and a press on the dimmed page stay too. `isDirty` is asked as things are
 * at that moment, so a form that has just been saved says it is not, and the Board follows at
 * once. What is handed back is the sheet, for the form to draw inside itself.
 */
export function useLeaveGuard(isDirty: () => boolean): ReactNode {
  const latest = useRef(isDirty);
  useEffect(() => {
    latest.current = isDirty;
  });
  const blocker = useBlocker({
    shouldBlockFn: () => latest.current(),
    enableBeforeUnload: () => latest.current(),
    withResolver: true,
  });
  const stay = () => blocker.reset?.();
  return (
    <Sheet label={words.title} open={blocker.status === 'blocked'} onClose={stay}>
      <div className="grid grid-cols-1 gap-24">
        <div className="grid grid-cols-1 gap-8">
          <h2 className="text-title-sm">{words.title}</h2>
          <p className="text-body-sm text-ink-soft">{words.means}</p>
        </div>
        <div className="grid grid-cols-1 gap-12">
          <Button onClick={stay}>{words.stay}</Button>
          <Button variant="secondary" onClick={() => blocker.proceed?.()}>
            {words.leave}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
