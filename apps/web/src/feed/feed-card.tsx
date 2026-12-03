import {
  dayOf,
  liveEvents,
  timeOfDay,
  timeZoneOrDevice,
  type Award,
  type Feed,
  type FeedItem,
} from '@nucleate/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { FeedActions } from './feed-actions';
import { api, photoAt, useAnswer, useLive } from '../api';
import { useMe } from '../shell/chapter';
import { text } from '../text';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Card } from '../ui/card';
import { keyboardIsOnPage } from '../ui/keyboard';
import { NotLoaded } from '../ui/not-loaded';
import { Bar } from '../ui/skeleton';
import { inSentence } from '../ui/title-link';

const words = text.feed;

/** A task's title in a sentence, leading to the task. */
function TaskLink({ task }: { task: { id: string; title: string } }) {
  const { chapter } = useMe();
  return (
    <Link
      to="/$chapter/task/$id"
      params={{ chapter: chapter.slug, id: task.id }}
      state={{ pressed: true }}
      className={inSentence}
    >
      {task.title}
    </Link>
  );
}

function News({ item }: { item: FeedItem }) {
  const { chapter } = useMe();
  if (item.kind === 'task')
    return (
      <>
        {words.finished(item.by.name)} “<TaskLink task={item.task} />”{words.after(item.xp)}
      </>
    );
  const person = item.kind === 'member' || item.kind === 'onboarding';
  const link = (
    <Link
      to={
        person
          ? '/$chapter/people/$id'
          : item.kind === 'wrap-up'
            ? '/$chapter/events/$id/crew'
            : '/$chapter/publications/$id'
      }
      params={{ chapter: chapter.slug, id: item.subject.id }}
      state={{ pressed: true }}
      className={inSentence}
    >
      {item.subject.title}
    </Link>
  );
  if (person)
    return (
      <>
        {link}
        {item.kind === 'onboarding' ? words.onboarded : words.joined}
      </>
    );
  return (
    <>
      {(item.kind === 'event'
        ? words.published
        : item.kind === 'wrap-up'
          ? words.wrapped
          : words.shared)(item.by.name)}{' '}
      “{link}”.
    </>
  );
}

function Finished({ item, zone }: { item: FeedItem; zone: string }) {
  const { chapter } = useMe();
  const at = new Date(item.at);
  return (
    <li className="flex gap-8 py-16 first:pt-0 last:pb-0">
      <Avatar size="small" name={item.by.name} src={photoAt(chapter.slug, item.by.photo)} alt="" />
      <div className="grid min-w-0 flex-1 grid-cols-1 gap-4 self-center">
        <p className="leading-reading wrap-anywhere">
          <News item={item} />
        </p>
        <p className="text-body-sm text-ink-soft">
          <time dateTime={item.at}>{text.when(dayOf(at, zone), timeOfDay(at, zone))}</time>
        </p>
        <FeedActions item={item} />
      </div>
    </li>
  );
}

/** One of the reader's own awards: the XP with what earned it, the task's title leading to the task. */
function Earned({ award }: { award: Award }) {
  const { chapter } = useMe();
  return (
    <li className="text-body-sm leading-reading wrap-anywhere">
      {words.earned[award.kind](award.xp)}
      {award.kind !== 'onboarding' && (
        <>
          {' '}
          “
          {award.kind === 'event-crew' ? (
            <Link
              to="/$chapter/events/$id/crew"
              params={{ chapter: chapter.slug, id: award.event.id }}
              state={{ pressed: true }}
              className={inSentence}
            >
              {award.event.title}
            </Link>
          ) : (
            <TaskLink task={award.task} />
          )}
          ”.
        </>
      )}
    </li>
  );
}

const waitingXp = (
  <p aria-hidden className="border-b border-line pb-16 text-body-sm">
    <Bar>{words.yourXp(0)}</Bar>
  </p>
);
const waitingNews = (
  <p aria-hidden className="text-body-sm">
    <Bar>{words.none}</Bar>
  </p>
);

/** The chapter shell reserves the feed's room while it checks the membership. */
export const feedWaitingShape = (
  <Card className="grid grid-cols-1 gap-16">
    {waitingXp}
    <p aria-hidden className="text-title-sm">
      <Bar>{words.title}</Bar>
    </p>
    {waitingNews}
  </Card>
);

function FeedList({ first, zone }: { first: Feed; zone: string }) {
  const { chapter } = useMe();
  const [items, setItems] = useState(first.items);
  const [next, setNext] = useState(first.next);
  const [status, setStatus] = useState<'ready' | 'loading' | 'failed'>('ready');
  const list = useRef<HTMLUListElement>(null);
  const focusAt = useRef<number | undefined>(undefined);
  useLayoutEffect(() => {
    if (focusAt.current === undefined) return;
    list.current?.children[focusAt.current]?.querySelector('a')?.focus();
    focusAt.current = undefined;
  }, [items]);
  const button = useRef<HTMLButtonElement>(null);
  const requested = useRef<string | null>(null);
  const load = useCallback(async () => {
    if (!next || requested.current === next) return;
    requested.current = next;
    setStatus('loading');
    try {
      const older = await api.olderFeed(chapter.slug, next);
      // Check focus when the answer arrives. A reader who moved on during a request keeps their place.
      if (button.current && document.activeElement === button.current && older.items.length) {
        focusAt.current = list.current?.childElementCount;
      }
      setItems((shown) => [...shown, ...older.items]);
      setNext(older.next);
      setStatus('ready');
    } catch {
      requested.current = null;
      setStatus('failed');
    }
  }, [next, chapter.slug]);
  useEffect(() => {
    if (!button.current || status !== 'ready' || !next) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) void load();
    });
    observer.observe(button.current);
    return () => {
      observer.disconnect();
    };
  }, [load, status, next]);
  if (!items.length) return <p className="text-body-sm text-ink-soft">{words.none}</p>;
  return (
    <>
      <ul ref={list} aria-label={words.title} className="grid grid-cols-1 divide-y divide-line">
        {items.map((item) => (
          <Finished key={item.id} item={item} zone={zone} />
        ))}
      </ul>
      {next && (
        <div className="grid justify-items-start gap-8">
          {status === 'failed' && (
            <p role="status" className="text-body-sm text-ink-soft">
              {words.olderFailed}
            </p>
          )}
          <Button
            variant="quiet"
            dense
            ref={button}
            loading={status === 'loading'}
            onClick={() => void load()}
          >
            {status === 'failed' ? text.load.retry : words.more}
          </Button>
        </div>
      )}
    </>
  );
}

export function FeedCard({ onboarded }: { onboarded: boolean }) {
  const { chapter, member } = useMe();
  const loaded = useAnswer(() => api.feed(chapter.slug));
  const refresh = loaded.refresh;
  useLive(chapter.slug, {
    onFirstOpen: refresh,
    onReopen: refresh,
    onEvent: (event) => {
      if (event === liveEvents.eventProgress) refresh();
    },
  });
  useEffect(() => {
    if (onboarded) refresh();
  }, [onboarded, refresh]);
  const zone = timeZoneOrDevice(member.timeZone);
  const returning = useLocation({ select: ({ hash }) => hash === 'feed' });
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (returning && keyboardIsOnPage()) heading.current?.focus({ preventScroll: true });
  }, [returning]);
  useLayoutEffect(() => {
    if (returning && document.activeElement === heading.current) {
      heading.current?.scrollIntoView({ block: 'start' });
    }
  }, [returning, loaded.state]);
  return (
    <Card className="grid grid-cols-1 gap-16" aria-busy={loaded.state === 'loading' || undefined}>
      {loaded.state === 'loading' && waitingXp}
      {loaded.state === 'ready' && (
        <div className="grid grid-cols-1 gap-8 border-b border-line pb-16">
          <p className="text-body-sm">{words.yourXp(loaded.data.xp)}</p>
          {loaded.data.mine.length > 0 && (
            <ul aria-label={words.yourAwards} className="grid grid-cols-1 gap-4">
              {loaded.data.mine.map((award) => (
                <Earned key={award.id} award={award} />
              ))}
            </ul>
          )}
        </div>
      )}
      <h2 id="feed" ref={heading} tabIndex={-1} className="justify-self-start text-title-sm">
        {words.title}
      </h2>
      {loaded.state === 'loading' && (
        <>
          {waitingNews}
          <p className="sr-only">{text.load.waiting}</p>
        </>
      )}
      {loaded.state === 'refused' && (
        <NotLoaded says={words.notLoaded} retry={loaded.retry} returnFocus={heading} />
      )}
      {loaded.state === 'ready' && (
        <FeedList key={loaded.data.items[0]?.id} first={loaded.data} zone={zone} />
      )}
    </Card>
  );
}
