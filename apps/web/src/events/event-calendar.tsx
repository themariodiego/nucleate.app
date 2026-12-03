import { scheduledEvents } from './scheduled-event-api';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { refusalOf, type Refusal } from '../api';
import { text } from '../text';
import { Button } from '../ui/button';
import { titleLink } from '../ui/title-link';

const words = text.events;

export function EventCalendar({ chapter, id }: { chapter: string; id: string }) {
  const [state, setState] = useState<'ready' | 'loading' | Refusal>('ready');
  async function download(button: HTMLButtonElement) {
    setState('loading');
    try {
      const file = await scheduledEvents.calendar(chapter, id);
      if (!button.isConnected) return;
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'event.ics';
      link.click();
      // Give the browser time to start reading the file before releasing it.
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 1000);
      setState('ready');
    } catch (error) {
      if (button.isConnected) setState(refusalOf(error));
    }
  }
  return (
    <div className="grid justify-items-start gap-8">
      <Button
        variant="secondary"
        loading={state === 'loading'}
        onClick={(event) => void download(event.currentTarget)}
      >
        {words.calendar}
      </Button>
      {state !== 'ready' && state !== 'loading' && (
        <p role="alert" className="text-body-sm text-ink-soft">
          {state === 'signed-out' ? words.sessionEnded : words.calendarFailed}
        </p>
      )}
      {state === 'signed-out' && (
        <Link to="/" className={titleLink}>
          {words.signInAgain}
        </Link>
      )}
    </div>
  );
}
