import { useChapterRecovery } from '../shell/chapter-route';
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
import { useLayoutEffect, useRef } from 'react';
import { refusalOf } from '../api';
import { useTabMember } from '../use-tab-member';
import { MemberChanged } from '../ui/member-changed';
import { useMemberFocus } from '../ui/member-focus';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { importWords, text } from '../text';
import { Card } from '../ui/card';
import { EmptyState } from '../ui/empty-state';
import { NotLoaded } from '../ui/not-loaded';
import { Button } from '../ui/button';
import { useEvent } from './use-event';
import { oncePerGesture } from '../ui/keyboard';
import { useEventCalendar } from './event-calendar';
import { EventMetadataWaiting, EventWaiting, EventsWaiting } from './events-waiting';
import { titleLink } from '../ui/title-link';
import { Bar } from '../ui/skeleton';
import { FileLinksCard } from '../links/file-links-card';

const words = text.events;

function When({
  at,
  zone,
  timeOnly = false,
  dateOnly = false,
}: {
  at: string;
  zone: string;
  timeOnly?: boolean;
  dateOnly?: boolean;
}) {
  const moment = new Date(at);
  if (dateOnly) return <time dateTime={at}>{dayOf(moment, zone)}</time>;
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
                <When at={event.startsAt} zone={zone} dateOnly={event.attended !== undefined} />
              </p>
              <Link
                data-member-focus={'event-' + event.id}
                to="/$chapter/events/$id"
                params={{ chapter: chapter.slug, id: event.id }}
                state={{ pressed: 'ifUnclaimed' }}
                className={titleLink}
              >
                {event.title}
              </Link>
              {event.attended !== undefined && (
                <p className="w-fit text-body-sm text-ink-soft">
                  {importWords.eventAttendance(event.attended)}
                </p>
              )}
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
  const { chapter, member } = useMe();
  const scope = useRef<HTMLDivElement>(null);
  const { remember, restore } = useMemberFocus(scope);
  const { state, guard } = useTabMember(
    chapter.slug,
    member.id,
    scheduledEvents.events,
    remember,
    true,
  );
  const denied =
    state.kind === 'changed' || (state.kind === 'refused' && refusalOf(state.error) !== 'failed');
  useLayoutEffect(() => {
    restore(denied ? 'denied' : state.kind === 'refused' ? 'retry' : state.kind);
  }, [state, denied, restore]);
  let rows;
  if (state.kind === 'ready') {
    rows =
      state.data.upcoming.length || state.data.past.length ? (
        <>
          <Rows title={words.upcoming} events={state.data.upcoming} empty={words.noUpcoming} />
          <Rows title={words.past} events={state.data.past} empty={words.noPast} />
        </>
      ) : (
        <EmptyState>{words.empty}</EmptyState>
      );
  } else if (denied)
    rows = <MemberChanged error={state.kind === 'refused' ? state.error : undefined} />;
  else if (state.kind === 'refused')
    rows = <NotLoaded says={words.failed} retry={guard.check} announce />;
  else rows = <EventsWaiting />;
  return (
    <div className="contents" ref={scope}>
      {rows}
    </div>
  );
}

function EventMetadata({ event }: { event: ScheduledEventDetail }) {
  const { member } = useMe();
  const zone = timeZoneOrDevice(member.timeZone);
  const imported = event.importedAttendance !== undefined;
  const start = new Date(event.startsAt);
  const end = new Date(event.endsAt);
  const sameDay = dateIn(start, zone) === dateIn(end, zone);
  const startZone = timeZoneLabel(zone, start);
  const endZone = timeZoneLabel(zone, end);
  return (
    <dl className="grid w-full grid-cols-1 gap-16 wrap-anywhere">
      <div>
        <dt className="text-body-sm text-ink-soft">{words.when}</dt>
        {imported ? (
          <dd>
            <When at={event.startsAt} zone={zone} dateOnly />
          </dd>
        ) : (
          <>
            <dd>
              <When at={event.startsAt} zone={zone} /> –{' '}
              <When at={event.endsAt} zone={zone} timeOnly={sameDay} />
            </dd>
            <dd className="text-body-sm text-ink-soft">
              {startZone === endZone ? startZone : words.zoneChange(startZone, endZone)}
            </dd>
          </>
        )}
      </div>
      {event.location && (
        <div>
          <dt className="text-body-sm text-ink-soft">{words.where}</dt>
          <dd className="w-fit">{event.location}</dd>
        </div>
      )}
      {event.audience && (
        <div>
          <dt className="text-body-sm text-ink-soft">{words.audience}</dt>
          <dd className="w-fit">{event.audience}</dd>
        </div>
      )}
      {event.importedAttendance !== undefined && (
        <div>
          <dt className="text-body-sm text-ink-soft">{importWords.eventAttendanceLabel}</dt>
          <dd className="w-fit">
            {importWords.eventAttendanceWithSignups(
              event.importedAttendance,
              event.importedSignups,
            )}
          </dd>
        </div>
      )}
      {event.signupOpen && (
        <div>
          <dt className="sr-only">{words.availability}</dt>
          <dd className="w-fit rounded-field bg-yellow-tint px-12 py-4 text-body-sm">
            {words.places(event.placesLeft)}
          </dd>
        </div>
      )}
    </dl>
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
    guard,
    answer: result,
    attendees,
    checking: verifying,
    pending,
    message,
    change,
    read,
    recoverFocus,
    signupButton,
    coveredWidth,
    facts,
    factsHeight,
    retryButton,
    recover,
  } = useEvent(chapter.slug, id, member.id);
  const titleRef = useTitleTakesKeyboard();
  const calendar = useEventCalendar(chapter.slug, id, member.id, guard, recoverFocus);
  const checking = guard.snapshot().kind !== 'ready';
  const recovery = useChapterRecovery(checking || result.state === 'refused');
  const backRef =
    (result.state === 'refused' && result.refusal === 'not-found') ||
    (result.state === 'ready' && result.data.importedAttendance !== undefined)
      ? recoverFocus
      : undefined;
  const back = (
    <Link
      to="/$chapter/$place"
      params={{ chapter: chapter.slug, place: 'events' }}
      state={{ pressed: 'ifUnclaimed' }}
      className={titleLink}
      ref={backRef}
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
    return recovery(
      <Card className="grid gap-16">
        <h1 {...(!calendar.signedOut && !recover.current && titleRef)} className="text-title">
          {result.refusal === 'not-found' ? words.missing : text.places.events.name}
        </h1>
        {calendar.signedOut ? (
          calendar.control
        ) : result.refusal === 'signed-out' || result.refusal === 'member-changed' ? (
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
                loading={verifying}
                onClick={() => void read()}
              >
                {text.load.retry}
              </Button>
            </div>
          )
        )}
        {back}
      </Card>,
    );
  // The signup controls keep their keyboard position while the guard replaces the facts.
  const event = result.data;
  const imported = event.importedAttendance !== undefined;
  const rosterHeading = event.signupOpen ? words.attendees : words.signedUp;
  const roster = attendees;
  return recovery(
    <>
      <Card className="grid grid-cols-1 justify-items-start gap-24">
        <div
          ref={facts}
          className="grid w-full content-start justify-items-start gap-24"
          aria-hidden={checking || undefined}
          style={checking ? { height: factsHeight.current, overflow: 'hidden' } : undefined}
        >
          <div className="grid gap-8">
            <h1 {...titleRef} className="text-title wrap-anywhere sm:text-title-lg">
              {checking ? <Bar>{words.upcoming}</Bar> : event.title}
            </h1>
            {(checking || event.description) && (
              <p className="leading-reading whitespace-pre-wrap wrap-anywhere">
                {checking ? <Bar>{words.failed}</Bar> : event.description}
              </p>
            )}
          </div>
          {checking ? <EventMetadataWaiting /> : <EventMetadata event={event} />}
        </div>
        {!imported && (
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
                className={
                  !checking && message === 'check' ? 'text-body-sm' : 'invisible text-body-sm'
                }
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
        )}
        {!imported && (
          <Link
            disabled={checking}
            tabIndex={0}
            to="/$chapter/events/$id/crew"
            params={{ chapter: chapter.slug, id }}
            state={{ pressed: 'ifUnclaimed' }}
            className={titleLink}
          >
            {words.crew}
          </Link>
        )}
        {!imported && calendar.control}
        {back}
        {!imported && roster && (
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
      <FileLinksCard targetKind="event" targetId={event.id} />
    </>,
    <Card className="grid justify-items-start gap-16">
      <h1 className="text-title sm:text-title-lg">{text.places.events.name}</h1>
      <Button loading variant="secondary" aria-label={words.checkingSignup}>
        {words.join}
      </Button>
      {back}
    </Card>,
  );
}
