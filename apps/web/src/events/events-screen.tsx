import { can } from '@nucleate/shared';
import { Link } from '@tanstack/react-router';
import { lazy, Suspense } from 'react';
import { useMe, useTitleTakesKeyboard } from '../shell/chapter';
import { text } from '../text';
import { Card } from '../ui/card';
import { titleLink } from '../ui/title-link';
import { EventWaiting, EventsWaiting } from './events-waiting';

const EventList = lazy(async () => ({ default: (await import('./scheduled-events')).EventList }));
const EventDetail = lazy(async () => ({
  default: (await import('./scheduled-events')).EventDetail,
}));

export function EventsScreen() {
  const { chapter, member } = useMe();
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
        {can(member, 'review-proposals') && (
          <Link
            className={titleLink}
            state={{ pressed: 'ifUnclaimed' }}
            to="/$chapter/events/review/{-$id}"
            params={{ chapter: chapter.slug }}
          >
            {text.planning.reviews}
          </Link>
        )}
        <Link
          className={titleLink}
          state={{ pressed: 'ifUnclaimed' }}
          to="/$chapter/events/drafts/{-$id}"
          params={{ chapter: chapter.slug }}
        >
          {text.planning.drafts}
        </Link>
      </div>
      <Suspense fallback={<EventsWaiting />}>
        <EventList />
      </Suspense>
    </Card>
  );
}

export function EventScreen({ id }: { id: string }) {
  return (
    <Suspense
      fallback={
        <Card className="mb-64">
          <EventWaiting />
        </Card>
      }
    >
      <EventDetail id={id} />
    </Suspense>
  );
}
