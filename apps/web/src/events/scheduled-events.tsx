import { scheduledEvents } from './scheduled-event-api';
import {
  dateIn,
  dayOf,
  timeOfDay,
  timeZoneLabel,
  timeZoneOrDevice,
  type Events,
  type EventDetail as ScheduledEventDetail,
} from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { useAnswer } from '../api';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { NotLoaded } from '../ui/not-loaded';
import { Button } from '../ui/button';
import { useEvent } from './use-event';
import { oncePerGesture } from '../ui/keyboard';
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

export function EventList() {
  const { chapter } = useMe();
  const result = useAnswer(() => scheduledEvents.events(chapter.slug));
  return result.state === 'loading' ? (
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
  );
}

function signupStatus(
  event: ScheduledEventDetail,
  message: ReturnType<typeof useEvent>['message'],
) {
  if (event.signup === 'waiting') return event.signupOpen ? words.waiting : words.closedWaiting;
  if (event.signup === 'confirmed')
    return event.signupOpen ? words.confirmed : words.closedConfirmed;
  if (!event.signupOpen) return words.closed;
  if (message === 'left') return words.left;
  return message === 'cancelled' ? words.cancelled : words.notSignedUp;
}

export function EventDetail({ id }: { id: string }) {
  const { chapter, member } = useMe();
  return <MemberEvent key={`${chapter.slug}:${member.id}:${id}`} id={id} />;
}

function MemberEvent({ id }: { id: string }) {
  const { chapter, member } = useMe();
  const {
    answer: result,
    attendees,
    checking,
    pending,
    message,
    change,
    read,
    recoverFocus,
    signupButton,
    coveredWidth,
    retryButton,
    recover,
  } = useEvent(chapter.slug, id, member.id);
  const titleRef = useTitleTakesKeyboard();
  const back = (
    <Link
      to="/$chapter/$place"
      params={{ chapter: chapter.slug, place: 'events' }}
      state={{ pressed: 'ifUnclaimed' }}
      className={titleLink}
      ref={result.state === 'refused' && result.refusal === 'not-found' ? recoverFocus : undefined}
    >
      {words.all}
    </Link>
  );
  if (result.state === 'loading')
    return (
      <Card className="mb-64">
        <EventWaiting />
      </Card>
    );
  if (result.state === 'refused')
    return (
      <Card className="grid gap-16">
        <h1 {...(!recover.current && titleRef)} className="text-title">
          {result.refusal === 'not-found' ? words.missing : text.places.events.name}
        </h1>
        {result.refusal === 'signed-out' || result.refusal === 'member-changed' ? (
          <>
            <p role="alert">
              {result.refusal === 'signed-out'
                ? words.signInForSignup
                : text.playbooks.memberChanged}
            </p>
            {result.refusal === 'signed-out' ? (
              <a href="/" className={titleLink} ref={recoverFocus}>
                {words.signInAgain}
              </a>
            ) : (
              <Button
                ref={recoverFocus}
                onClick={() => {
                  window.location.reload();
                }}
              >
                {text.notifications.reload}
              </Button>
            )}
          </>
        ) : (
          result.refusal !== 'not-found' && (
            <div className="grid justify-items-start gap-8">
              <p role="alert">{words.detailFailed}</p>
              <Button
                ref={(node) => {
                  retryButton.current = node;
                  recoverFocus(node);
                }}
                loading={checking}
                onClick={() => void read()}
              >
                {text.load.retry}
              </Button>
            </div>
          )
        )}
        {back}
      </Card>
    );
  const event = result.data;
  const rosterHeading = event.signupOpen ? words.attendees : words.signedUp;
  const roster = attendees ?? (checking ? event.attendees : undefined);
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
        {event.signupOpen && (
          <div>
            <dt className="sr-only">{words.availability}</dt>
            <dd className="w-fit rounded-field bg-yellow-tint px-12 py-4 text-body-sm">
              {words.places(event.placesLeft)}
            </dd>
          </div>
        )}
      </dl>
      <section aria-label={words.registration} className="grid justify-items-start gap-8">
        <p
          role="status"
          className="w-fit text-body-sm"
          ref={!event.signupOpen ? recoverFocus : undefined}
          tabIndex={!event.signupOpen ? -1 : undefined}
        >
          {checking ? words.checkingSignup : signupStatus(event, message)}
        </p>
        {event.signupOpen && (
          <p
            role={!checking && message === 'check' ? 'alert' : undefined}
            aria-hidden={checking || message !== 'check' || undefined}
            className={!checking && message === 'check' ? 'text-body-sm' : 'invisible text-body-sm'}
          >
            {words.checked}
          </p>
        )}
        {event.signupOpen && (
          <Button
            ref={(node) => {
              signupButton.current = node;
              recoverFocus(node);
            }}
            style={checking ? { width: coveredWidth.current } : undefined}
            aria-label={checking ? words.checkingSignup : undefined}
            variant={checking || event.signup ? 'secondary' : 'primary'}
            aria-disabled={checking}
            loading={checking || pending}
            {...oncePerGesture(() => void change(!event.signup))}
          >
            {checking
              ? null
              : event.signup === 'confirmed'
                ? words.cancel
                : event.signup === 'waiting'
                  ? words.leave
                  : event.placesLeft
                    ? words.join
                    : words.wait}
          </Button>
        )}
      </section>
      <Link
        to="/$chapter/events/$id/crew"
        params={{ chapter: chapter.slug, id }}
        state={{ pressed: 'ifUnclaimed' }}
        className={titleLink}
      >
        {words.crew}
      </Link>
      <EventCalendar chapter={chapter.slug} id={event.id} />
      {back}
      {roster && (
        <section
          aria-hidden={checking || undefined}
          className={`grid gap-8 ${checking ? 'invisible' : ''}`}
        >
          <h2 className="w-fit text-title-sm">{rosterHeading}</h2>
          {roster.length ? (
            <ul aria-label={rosterHeading} className="grid gap-4">
              {roster.map((person) => (
                <li key={person.id} className="w-fit wrap-anywhere">
                  {(!checking && person.name) || words.unnamed}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-body-sm text-ink-soft">
              {event.signupOpen ? words.noAttendees : words.nobodySignedUp}
            </p>
          )}
        </section>
      )}
    </Card>
  );
}
