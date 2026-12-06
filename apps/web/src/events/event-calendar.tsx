import { Link } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { memberChanged, refusalOf } from '../api';
import { text } from '../text';
import { Button } from '../ui/button';
import { titleLink } from '../ui/title-link';
import { scheduledEvents } from './scheduled-event-api';
import type { useEvent } from './use-event';

const words = text.events;

export function useEventCalendar(
  chapter: string,
  id: string,
  member: string,
  guard: ReturnType<typeof useEvent>['guard'],
  recoverFocus: (node: HTMLElement | null) => void,
) {
  const [receipt, setReceipt] = useState<{ current: () => boolean; failed: boolean }>();
  const expired = useRef(false);
  const state = guard.snapshot();
  useLayoutEffect(() => {
    if (state.kind === 'ready') expired.current = false;
  }, [state]);
  const signedOut =
    expired.current &&
    (state.kind === 'checking' ||
      (state.kind === 'refused' && refusalOf(state.error) === 'signed-out'));
  async function download(button: HTMLButtonElement) {
    const ticket = guard.ticket();
    if (!ticket) return;
    expired.current = false;
    setReceipt({ current: ticket.current, failed: false });
    try {
      const file = await scheduledEvents.calendar(chapter, id, member);
      if (!ticket.current() || !button.isConnected) return;
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'event.ics';
      link.click();
      // Give the browser time to start reading the file before releasing it.
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
      setReceipt(undefined);
    } catch (error) {
      if (!ticket.current() || !button.isConnected) return;
      if (memberChanged(error) || refusalOf(error) !== 'failed') {
        if (refusalOf(error) === 'signed-out') expired.current = true;
        guard.deny(error);
      } else setReceipt({ current: ticket.current, failed: true });
    }
  }
  const current = receipt?.current() ? receipt : undefined;
  return {
    signedOut,
    control: (
      <div className="grid justify-items-start gap-8">
        <Button
          variant="secondary"
          ref={signedOut ? recoverFocus : undefined}
          data-chapter-recovery-focus={signedOut || undefined}
          loading={current !== undefined && !current.failed}
          aria-disabled={state.kind !== 'ready'}
          onClick={(event) => void download(event.currentTarget)}
        >
          {words.calendar}
        </Button>
        {(signedOut || current?.failed) && (
          <p role="alert" className="text-body-sm text-ink-soft">
            {signedOut ? words.sessionEnded : words.calendarFailed}
          </p>
        )}
        {signedOut && (
          <Link to="/" className={titleLink}>
            {words.signInAgain}
          </Link>
        )}
      </div>
    ),
  };
}
