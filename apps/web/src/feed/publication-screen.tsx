import { dayOf, timeOfDay, timeZoneOrDevice } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { api, useAnswer } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { NotLoaded } from '../ui/not-loaded';
import { waitingLine } from '../ui/skeleton';
import { titleLink } from '../ui/title-link';

export function PublicationScreen({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const result = useAnswer(() => api.publication(chapter.slug, id));
  const heading = useTitleTakesKeyboard();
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
  if (result.state === 'refused')
    return (
      <Card>
        {result.refusal === 'not-found' ? (
          <div className="grid grid-cols-1 gap-16">
            <h1 {...heading} className="text-title">
              {words.publicationMissing}
            </h1>
            <Link
              to="/$chapter/$place"
              params={{ chapter: chapter.slug, place: 'home' }}
              hash="feed"
              className={titleLink}
            >
              {words.backToFeed}
            </Link>
          </div>
        ) : (
          <NotLoaded says={words.publicationFailed} retry={result.retry} />
        )}
      </Card>
    );
  const { title, body, by, at, kind } = result.data;
  const moment = new Date(at);
  const zone = timeZoneOrDevice(member.timeZone);
  return (
    <Card className="grid grid-cols-1 gap-16">
      <h1 {...heading} className="text-title wrap-anywhere sm:text-title-lg">
        {title}
      </h1>
      <p className="text-body-sm wrap-anywhere text-ink-soft">
        {(kind === 'event' ? words.published : words.shared)(by.name)} ·{' '}
        <time dateTime={at}>{text.when(dayOf(moment, zone), timeOfDay(moment, zone))}</time>
      </p>
      <p className="leading-reading whitespace-pre-wrap wrap-anywhere">{body}</p>
    </Card>
  );
}
