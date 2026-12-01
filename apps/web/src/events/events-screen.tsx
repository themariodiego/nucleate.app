import {
  dateIn,
  dayOf,
  timeOfDay,
  timeZoneLabel,
  timeZoneOrDevice,
  type Events,
} from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { api, useAnswer } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { NotLoaded } from '../ui/not-loaded';
import { EventCalendar } from './event-calendar';
import { EventWaiting, EventsWaiting } from './events-waiting';
import { titleLink } from '../ui/title-link';

const words = text.events;

function When({ at, zone, timeOnly = false }: { at: string; zone: string; timeOnly?: boolean }) {
  const moment = new Date(at);
  const time = timeOfDay(moment, zone);
  return <time dateTime={at}>{timeOnly ? time : text.when(dayOf(moment, zone), time)}</time>;
}

function Rows({
  events,
  title,
  empty,
}: {
  events: Events['upcoming'];
  title: string;
  empty: string;
}) {
  const { chapter, member } = useMe();
  const zone = timeZoneOrDevice(member.timeZone);
  return (
    <section className="grid gap-8">
      <h2 className="text-title-sm">{title}</h2>
      {events.length ? (
        <ul aria-label={title} className="divide-y divide-line">
          {events.map((event) => (
            <li key={event.id} className="grid justify-items-start py-8">
              <p className="text-body-sm text-ink-soft">
                <When at={event.startsAt} zone={zone} />
              </p>
              <Link
                to="/$chapter/events/$id"
                params={{ chapter: chapter.slug, id: event.id }}
                state={{ pressed: 'ifUnclaimed' }}
                className={titleLink}
              >
                {event.title}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-body-sm text-ink-soft">{empty}</p>
      )}
    </section>
  );
}

export function EventsScreen() {
  const { chapter } = useMe();
  const result = useAnswer(() => api.events(chapter.slug));
  return (
    <Card className="grid grid-cols-1 gap-24">
      <h1 {...useTitleTakesKeyboard()} className="text-title sm:text-title-lg">
        {text.places.events.name}
      </h1>
      <div className="flex flex-wrap gap-x-24 gap-y-4">
        <Link
          className={titleLink}
          to="/$chapter/events/proposals/new"
          params={{ chapter: chapter.slug }}
          state={{ pressed: 'ifUnclaimed' }}
        >
          {text.proposals.new}
        </Link>
        <Link
          className={titleLink}
          to="/$chapter/events/proposals"
          params={{ chapter: chapter.slug }}
          state={{ pressed: 'ifUnclaimed' }}
        >
          {text.proposals.mine}
        </Link>
      </div>
      {result.state === 'loading' ? (
        <EventsWaiting />
      ) : result.state === 'refused' ? (
        <NotLoaded says={words.failed} retry={result.retry} />
      ) : result.data.upcoming.length || result.data.past.length ? (
        <>
          <Rows title={words.upcoming} events={result.data.upcoming} empty={words.noUpcoming} />
          <Rows title={words.past} events={result.data.past} empty={words.noPast} />
        </>
      ) : (
        <EmptyState>{words.empty}</EmptyState>
      )}
    </Card>
  );
}

export function EventScreen({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const result = useAnswer(() => api.event(chapter.slug, id));
  const titleRef = useTitleTakesKeyboard();
  const back = (
    <Link
      to="/$chapter/$place"
      params={{ chapter: chapter.slug, place: 'events' }}
      state={{ pressed: 'ifUnclaimed' }}
      className={titleLink}
    >
      {words.all}
    </Link>
  );
  if (result.state === 'loading')
    return (
      <Card>
        <EventWaiting />
      </Card>
    );
  if (result.state === 'refused')
    return (
      <Card className="grid gap-16">
        <h1 {...titleRef} className="text-title">
          {result.refusal === 'not-found' ? words.missing : text.places.events.name}
        </h1>
        {result.refusal !== 'not-found' && (
          <NotLoaded says={words.detailFailed} retry={result.retry} />
        )}
        {back}
      </Card>
    );
  const event = result.data;
  const zone = timeZoneOrDevice(member.timeZone);
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  const sameDay = dateIn(start, zone) === dateIn(end, zone);
  const startZone = timeZoneLabel(zone, start);
  const endZone = timeZoneLabel(zone, end);
  return (
    <Card className="grid grid-cols-1 justify-items-start gap-24">
      <div className="grid gap-8">
        <h1 {...titleRef} className="text-title wrap-anywhere sm:text-title-lg">
          {event.title}
        </h1>
        <p className="leading-reading whitespace-pre-wrap wrap-anywhere">{event.description}</p>
      </div>
      <dl className="grid w-full grid-cols-1 gap-16 wrap-anywhere">
        <div>
          <dt className="text-body-sm text-ink-soft">{words.when}</dt>
          <dd>
            <When at={event.startsAt} zone={zone} /> –{' '}
            <When at={event.endsAt} zone={zone} timeOnly={sameDay} />
          </dd>
          <dd className="text-body-sm text-ink-soft">
            {startZone === endZone ? startZone : words.zoneChange(startZone, endZone)}
          </dd>
        </div>
        <div>
          <dt className="text-body-sm text-ink-soft">{words.where}</dt>
          <dd className="w-fit">{event.location}</dd>
        </div>
        <div>
          <dt className="text-body-sm text-ink-soft">{words.audience}</dt>
          <dd className="w-fit">{event.audience}</dd>
        </div>
        <div>
          <dt className="sr-only">{words.availability}</dt>
          <dd className="w-fit rounded-field bg-yellow-tint px-12 py-4 text-body-sm">
            {words.places(event.placesLeft)}
          </dd>
        </div>
      </dl>
      <EventCalendar chapter={chapter.slug} id={event.id} />
      {back}
    </Card>
  );
}
