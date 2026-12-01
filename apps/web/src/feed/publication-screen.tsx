import { dayOf, timeOfDay, timeZoneOrDevice } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useCallback, useState } from 'react';
import { api, useAnswer } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { giveKeyboardTo, keyboardIsOnPage } from '../ui/keyboard';
import { waitingLine } from '../ui/skeleton';
import { titleLink } from '../ui/title-link';

export function PublicationScreen({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const result = useAnswer(() => api.publication(chapter.slug, id));
  const [retried, setRetried] = useState(false);
  const { ref: takeKeyboard, tabIndex } = useTitleTakesKeyboard(
    retried || result.state === 'refused',
  );
  const onTitle = useCallback(
    (title: HTMLHeadingElement | null) => {
      if (keyboardIsOnPage()) takeKeyboard(title);
    },
    [takeKeyboard],
  );
  const words = text.feed;
  if (result.state === 'loading')
    return (
      <Card aria-busy className="grid grid-cols-1 gap-16">
        <div aria-hidden className="grid grid-cols-1 gap-16">
          {waitingLine(words.publicationMissing, 'text-title sm:text-title-lg')}
          {waitingLine(words.published(text.home.title), 'text-body-sm max-sm:min-h-two-lines')}
          {waitingLine(text.home.checkAddress, 'leading-reading max-sm:min-h-two-lines')}
        </div>
        <p className="sr-only">{text.load.waiting}</p>
      </Card>
    );
  if (result.state === 'refused') {
    const missing = result.refusal === 'not-found';
    return (
      <Card className="grid grid-cols-1 justify-items-start gap-16">
        <h1 ref={onTitle} tabIndex={tabIndex} className="text-title sm:text-title-lg">
          {missing ? words.publicationMissing : words.publicationFailed}
        </h1>
        {missing ? (
          <Link
            to="/$chapter/$place"
            params={{ chapter: chapter.slug, place: 'home' }}
            hash="feed"
            className={titleLink}
          >
            {words.backToFeed}
          </Link>
        ) : (
          <Button
            variant="secondary"
            onClick={() => {
              giveKeyboardTo(null);
              setRetried(true);
              result.retry();
            }}
          >
            {text.load.retry}
          </Button>
        )}
      </Card>
    );
  }
  const { title, body, by, at, kind } = result.data;
  const moment = new Date(at);
  const zone = timeZoneOrDevice(member.timeZone);
  return (
    <Card className="grid grid-cols-1 gap-16">
      <h1 ref={onTitle} tabIndex={tabIndex} className="text-title wrap-anywhere sm:text-title-lg">
        {title}
      </h1>
      <p className="text-body-sm wrap-anywhere text-ink-soft">
        {(kind === 'event' ? words.published : words.shared)(by.name)} ·{' '}
        <time dateTime={at}>{text.when(dayOf(moment, zone), timeOfDay(moment, zone))}</time>
      </p>
      <p className="leading-reading whitespace-pre-wrap wrap-anywhere">{body}</p>
      {result.data.scheduled && (
        <Link
          className={titleLink}
          to="/$chapter/events/$id"
          params={{ chapter: chapter.slug, id }}
          state={{ pressed: 'ifUnclaimed' }}
        >
          {text.events.details}
        </Link>
      )}
    </Card>
  );
}
